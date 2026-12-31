/* CLIENTS:BEGIN — carteira de clientes no aparelho: um registro por cliente, senha opcional (AES-GCM) e arquivo de backup. Sem DOM.
   Regras de segurança dos dados:
   - o cliente aberto fica em KEY e leva o próprio id (_cid) no mesmo registro: a troca de cliente é uma gravação só, sem estado intermediário;
   - os demais ficam em SLOT + id. Um registro só some quando a cópia nova já foi gravada;
   - com senha, tudo é cifrado antes de ir para o armazenamento. A senha não é guardada e não há como recuperá-la. */
const Clients = (function () {
  "use strict";

  const KEY = "asset-planning-v2", LEGACY = "bussola-aposentadoria-v1", REG = "asset-planning-clients", SLOT = "asset-planning-c:", VAULT = "asset-planning-vault";
  const ITER = 600000, MIN_PASS = 8;
  const KIND_ALL = "asset-planning-clients", KIND_ENC = "asset-planning-encrypted";
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = (buf) => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const newId = () => "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const validId = (id) => typeof id === "string" && /^[a-z0-9]{2,40}$/i.test(id);
  const cidOf = (raw) => { const m = /^\{"_cid":"([a-z0-9]{2,40})"/i.exec(raw || ""); return m ? m[1] : null; };
  const pack = (id, state) => JSON.stringify(Object.assign({ _cid: id }, state));

  /* ---------- cifra ---------- */
  function codec(cryptoObj) {
    const sub = cryptoObj && cryptoObj.subtle;
    const rnd = (n) => cryptoObj.getRandomValues(new Uint8Array(n));
    async function derive(pass, salt, iter) {
      const k = await sub.importKey("raw", enc.encode(String(pass).normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
      return sub.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: salt, iterations: iter }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    }
    async function seal(key, text, label) { const iv = rnd(12); return "enc1:" + b64(iv) + ":" + b64(await sub.encrypt({ name: "AES-GCM", iv: iv, additionalData: enc.encode(label) }, key, enc.encode(text))); }
    async function open(key, box, label) { const p = String(box).split(":"); if (p[0] !== "enc1" || p.length !== 3) throw new Error("formato"); return dec.decode(await sub.decrypt({ name: "AES-GCM", iv: unb64(p[1]), additionalData: enc.encode(label) }, key, unb64(p[2]))); }
    return { ok: !!sub, rnd: rnd, derive: derive, seal: seal, open: open };
  }

  /* ---------- armazenamento com senha opcional: leitura e escrita síncronas, cifra em segundo plano ---------- */
  function createStore(ls, cryptoObj, opts) {
    const C = codec(cryptoObj), iter = (opts && opts.iterations) || ITER;
    let key = null, mem = {}, dirty = new Set(), running = null, onError = null;
    const readMeta = () => { try { const m = JSON.parse(ls.getItem(VAULT)); return m && m.salt && m.check ? m : null; } catch (e) { return null; } };
    let meta = readMeta();
    const managed = (k) => k === KEY || k === REG || k.indexOf(SLOT) === 0;
    const keys = () => { const out = []; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (managed(k)) out.push(k); } return out; };
    const locked = () => !!meta && !key;
    async function drain() {
      while (dirty.size) {
        const k = dirty.values().next().value, v = mem[k]; dirty.delete(k);
        if (v === undefined) continue;
        const box = await C.seal(key, v, k);
        if (mem[k] !== v) { if (mem[k] !== undefined) dirty.add(k); continue; }
        try { ls.setItem(k, box); } catch (e) { if (onError) onError(e); }
      }
    }
    const flush = () => running || (running = drain().finally(() => { running = null; if (dirty.size) return flush(); }));
    function get(k) { if (!meta) return ls.getItem(k); return key && mem[k] !== undefined ? mem[k] : null; }
    function set(k, v) {
      if (locked()) throw new Error("bloqueado");
      if (!meta) { ls.setItem(k, v); return; }
      mem[k] = v; dirty.add(k); flush();
    }
    function remove(k) { if (locked()) throw new Error("bloqueado"); delete mem[k]; dirty.delete(k); ls.removeItem(k); }
    async function unlock(pass) {
      const m = readMeta(); if (!m) return { ok: true, bad: [] };
      const kk = await C.derive(pass, unb64(m.salt), m.iter);
      try { if (await C.open(kk, m.check, VAULT) !== "ok") return { ok: false }; } catch (e) { return { ok: false }; }
      const next = {}, bad = [];
      for (const k of keys()) { const raw = ls.getItem(k); if (raw.indexOf("enc1:") !== 0) { next[k] = raw; continue; } try { next[k] = await C.open(kk, raw, k); } catch (e) { bad.push(k); } }
      meta = m; key = kk; mem = next;
      return { ok: true, bad: bad };
    }
    async function enable(pass) {
      if (locked()) throw new Error("bloqueado");
      if (String(pass).length < MIN_PASS) throw new Error("curta");
      if (meta) await flush();
      const plain = (k) => (meta ? mem[k] : ls.getItem(k));
      const salt = C.rnd(16), kk = await C.derive(pass, salt, iter), check = await C.seal(kk, "ok", VAULT), src = {}, box = {};
      for (let pass2 = 0; pass2 < 20; pass2++) {      // refaz o que mudou enquanto a cifra rodava
        const todo = keys().filter((k) => plain(k) != null && src[k] !== plain(k)); if (!todo.length) break;
        for (const k of todo) { src[k] = plain(k); box[k] = await C.seal(kk, src[k], k); }
      }
      const ks = keys().filter((k) => plain(k) != null), old = {}, oldMeta = ls.getItem(VAULT); if (ks.some((k) => src[k] !== plain(k))) throw new Error("ocupado");
      ks.concat([LEGACY]).forEach((k) => { old[k] = ls.getItem(k); });
      const nm = { v: 1, salt: b64(salt), iter: iter, check: check };
      try { ls.removeItem(LEGACY); ks.forEach((k) => ls.setItem(k, box[k])); ls.setItem(VAULT, JSON.stringify(nm)); }
      catch (e) { Object.keys(old).forEach((k) => { ls.removeItem(k); }); Object.keys(old).forEach((k) => { if (old[k] != null) ls.setItem(k, old[k]); }); if (oldMeta) ls.setItem(VAULT, oldMeta); else ls.removeItem(VAULT); throw e; }
      const m2 = {}; ks.forEach((k) => { m2[k] = src[k]; }); meta = nm; key = kk; mem = m2; dirty = new Set();
    }
    async function verify(pass) { if (!meta) return true; try { return (await C.open(await C.derive(pass, unb64(meta.salt), meta.iter), meta.check, VAULT)) === "ok"; } catch (e) { return false; } }
    async function disable(pass) {
      if (locked() || !meta) return false;
      if (!(await verify(pass))) return false;
      await flush();
      Object.keys(mem).forEach((k) => ls.setItem(k, mem[k]));
      ls.removeItem(VAULT); meta = null; key = null; mem = {}; return true;
    }
    function wipe() { keys().concat([VAULT, LEGACY]).forEach((k) => ls.removeItem(k)); meta = null; key = null; mem = {}; dirty = new Set(); }
    // outra aba gravou: atualiza a cópia em memória. Devolve "reload" quando a senha mudou lá
    async function external(k) {
      if (k === null || k === VAULT) return "reload";
      if (!meta || !key || !managed(k)) return "";
      const raw = ls.getItem(k); if (raw == null) { delete mem[k]; dirty.delete(k); return ""; }
      try { mem[k] = await C.open(key, raw, k); } catch (e) { /* mantém a cópia atual */ }
      return "";
    }
    const usedBytes = () => { let n = 0; for (let i = 0; i < ls.length; i++) { const k = ls.key(i); n += k.length + (ls.getItem(k) || "").length; } return n; };
    return { get: get, set: set, remove: remove, locked: locked, protectedOn: () => !!meta, cryptoOk: C.ok, unlock: unlock, relock: () => { key = null; mem = {}; dirty = new Set(); }, enable: enable, disable: disable, verify: verify, flush: flush, wipe: wipe, external: external, usedBytes: usedBytes,
      onError: (f) => { onError = f; }, sealFile: async (text) => { const box = await C.seal(key, text, KIND_ENC); return JSON.stringify({ kind: KIND_ENC, v: 1, salt: meta.salt, iter: meta.iter, data: box }); } };
  }

  async function openFile(cryptoObj, file, pass) {
    const C = codec(cryptoObj), it = Number(file.iter); if (!(it >= 1000 && it <= 5000000)) throw new Error("formato");
    return JSON.parse(await C.open(await C.derive(pass, unb64(file.salt), it), file.data, KIND_ENC));
  }

  /* ---------- carteira ---------- */
  function createBook(store) {
    function reg() {
      let r = null; try { r = JSON.parse(store.get(REG)); } catch (e) { r = null; }
      const seen = {}, list = (r && Array.isArray(r.list) ? r.list : []).filter((x) => x && validId(x.id) && !seen[x.id] && (seen[x.id] = 1));
      return { v: 1, list: list.map((x) => ({ id: x.id, name: String(x.name || "").slice(0, 80), net: isFinite(x.net) ? Number(x.net) : 0, done: isFinite(x.done) ? Number(x.done) : 0, at: typeof x.at === "string" ? x.at.slice(0, 30) : "" })) };
    }
    const saveReg = (r) => store.set(REG, JSON.stringify(r));
    const currentId = () => cidOf(store.get(KEY));
    // grava o cliente `id`; se outra aba abriu outro cliente em KEY, grava no lugar do próprio `id`, nunca por cima dele
    function save(id, state, info) {
      const r = reg(), e = r.list.find((x) => x.id === id), cur = currentId(), raw = pack(id, state);
      if (!e && r.list.length && cur !== null && cur !== id) return "excluido";
      const k = cur === null || cur === id ? KEY : SLOT + id;
      const same = store.get(k) === raw;
      if (!same) store.set(k, raw);
      const meta = { id: id, name: info.name, net: info.net, done: info.done, at: same && e ? e.at : info.at };
      if (!e || e.name !== meta.name || e.net !== meta.net || e.done !== meta.done || e.at !== meta.at) { if (e) Object.assign(e, meta); else r.list.push(meta); saveReg(r); }
      return same ? "igual" : "salvo";
    }
    function read(id) { const cur = store.get(KEY); const raw = cidOf(cur) === id ? cur : store.get(SLOT + id); if (!raw) return null; try { const o = JSON.parse(raw); delete o._cid; return o; } catch (e) { return null; } }
    // abre `id`: guarda a cópia do atual antes de qualquer outra gravação
    function open(id) {
      const cur = store.get(KEY), cid = cidOf(cur); if (cid === id) return read(id);
      const next = store.get(SLOT + id); if (!next) return null;
      if (cid) store.set(SLOT + cid, cur);
      store.set(KEY, next); store.remove(SLOT + id);
      return read(id);
    }
    function add(id, state, info) { const r = reg(); store.set(SLOT + id, pack(id, state)); r.list.push({ id: id, name: info.name, net: info.net, done: info.done, at: info.at }); saveReg(r); }
    function drop(id) { const r = reg(); r.list = r.list.filter((x) => x.id !== id); if (currentId() === id) store.remove(KEY); store.remove(SLOT + id); saveReg(r); }
    const exportAll = (now) => ({ kind: KIND_ALL, v: 1, exportedAt: now, clients: reg().list.map((x) => ({ id: x.id, state: read(x.id) })).filter((x) => x.state) });
    return { reg: reg, currentId: currentId, save: save, read: read, open: open, add: add, drop: drop, exportAll: exportAll };
  }

  // Lista de clientes contida num arquivo lido: todos, ou um backup antigo de um cliente só. null = não é um backup desta ferramenta
  function parseBackup(o) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    if (o.kind === KIND_ALL) return (Array.isArray(o.clients) ? o.clients : []).filter((x) => x && x.state && typeof x.state === "object").slice(0, 500).map((x) => ({ id: validId(x.id) ? x.id : null, state: x.state }));
    if (o.profile && (o.assets || o.cashflow || o.diag)) { const s = Object.assign({}, o); delete s._cid; return [{ id: null, state: s }]; }
    return null;
  }
  const isEncrypted = (o) => !!(o && o.kind === KIND_ENC && o.salt && o.data);

  return { KEY, LEGACY, REG, SLOT, VAULT, MIN_PASS, createStore, createBook, openFile, parseBackup, isEncrypted, newId, cidOf };
})();
if (typeof module !== "undefined") module.exports = Clients;
/* CLIENTS:END */
