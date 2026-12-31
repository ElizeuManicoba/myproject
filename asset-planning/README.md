# Asset Planning

Ferramenta de planejamento financeiro para reuniões com clientes, em PT-BR. Segue as etapas da conversa e termina
em um diagnóstico claro, um plano de ação e um **IPS de planejamento** (o compromisso que o cliente assume).
Tudo roda no navegador; os dados ficam no aparelho (`localStorage`) e saem por backup em arquivo.
Aceita vários clientes por aparelho, com senha opcional (AES-GCM, chave por PBKDF2; a senha não é guardada nem recuperável).

## A reunião em sete etapas

| # | Etapa | Telas | Pergunta que a etapa responde |
|---|-------|-------|-------------------------------|
| 1 | Abertura | roteiro, cliente, documentos, percepção de risco, profissional e escopo | Quem é o cliente e o que espera? |
| 2 | Diagnóstico | balanço, fluxo, reserva, indicadores, qualidade dos dados | Qual é a situação de hoje? |
| 3 | Objetivos | metas de vida | O que o cliente quer realizar e até quando? |
| 4 | Análises | caixa e dívidas, proteção, aposentadoria, meta com o aporte, compra e crédito, sucessão | Os recursos dão conta? |
| 5 | Tributação (opcional) | IRPF mensal, IRPF anual e PGBL, PGBL no longo prazo | Há eficiência tributária a avaliar? |
| 6 | Síntese e plano | diagnóstico final, plano de ação | O que priorizar e quem faz o quê? |
| 7 | Compromisso | compromissos, IPS, aceite | O cliente assume estes compromissos? |

### Meta com o aporte (Objetivos × Aposentadoria)

Responde, na mesma tela, à pergunta que atravessa as duas etapas: se parte do aporte da aposentadoria financiar uma meta,
quanto a família junta, quanto continua indo para a aposentadoria e como muda a renda mensal projetada (R$ de hoje,
estratégia Consumir a Reserva). O cliente escolhe a meta, experimenta o valor mensal e decide se, ao fim da meta, o valor
volta para a aposentadoria ou continua fora. Três caminhos ficam lado a lado (sem redirecionar, só durante a meta, até a
aposentadoria). Premissas e memória de cálculo abrem a um toque: a renda é recalculada por fórmula fechada e conferida com o
motor mês a mês. Explorar não muda o plano; "Adotar" grava a decisão (`redirects` no estado), guarda antes uma versão do
plano vigente e cria a ação, o memorando de decisão e o compromisso do IPS (valor, prazo, responsável, destino ao fim da
meta e data de revisão). Desfazer remove os registros ligados.

Regras do redirecionamento: o valor sai do aporte no fim de cada mês, até o vencimento acordado (`endsOn`) ou, se o
destino ao fim for "fora", até a aposentadoria; a meta recebe exatamente os mesmos valores, mês a mês e em R$ de hoje
(aporte reajustado: constante; aporte fixo em R$ nominais: cada parcela perde o mesmo poder de compra nos dois lados).
Meta que vence depois da aposentadoria recebe só os aportes até a aposentadoria, nas duas telas. Na revisão, o prazo
restante é contado até o vencimento e só mudam prazo, responsável e data de revisão; antes, uma versão é guardada.
Excluir uma meta com decisão vigente pede o destino do valor (aposentadoria, outra meta ou orçamento da família): a ação
e o compromisso antigos ficam encerrados, como histórico.
Com decisão vigente, o simulador usa o prazo salvo (aportes restantes até o vencimento): esse é o cenário marcado como
plano vigente, com a mesma renda da tela Aposentadoria. Se o prazo salvo for menor que o da meta, a simulação até a data
da meta aparece à parte, marcada como alternativa.
No vencimento, a decisão sai das vigentes. Com retorno à aposentadoria, o valor volta a Objetivos, ao limite do
simulador e ao IPS; a ação fica concluída e o compromisso fica na lista, desmarcado, como "Cumprido". Com o valor mantido
fora, ele passa ao orçamento da família até a aposentadoria, com ação e compromisso próprios. Nos dois casos, uma versão
"Antes do vencimento" guarda o registro como estava.

Versões (fotografias do plano e comparação) é um utilitário fora das etapas. O aceite do IPS guarda uma versão
automaticamente, para comparar nas revisões.

O IPS é uma declaração de política de **planejamento**: objetivos, situação, compromissos, regras de decisão e
revisão, responsabilidades, escopo e conflitos. Não escolhe investimentos nem recomenda valores mobiliários; a
seção de diretrizes de investimento só é preenchível quando o perfil indica autorização de consultor da CVM, e o
texto é sempre do consultor.

## Estrutura

    src/          código-fonte (CSS, HTML do corpo, módulos JS puros e app.js com a interface)
    tests/        testes unitários em Node (sem dependências) e de navegador (Playwright)
    dist/         saída do build: fragmento para artefato do claude.ai e página autônoma
    ../docs/      site para o GitHub Pages (app instalável, funciona sem internet), na raiz do repositório
    build.py      monta dist/ e ../docs/ a partir de src/

Módulos de cálculo (`engine`, `irpf`, `planning`, `goals`, `debt`, `protection`, `succession`, `versions`,
`tradeoff`, `synthesis`) não tocam o DOM e funcionam em Node. Valores em R$ de hoje (poder de compra constante).

## Build e testes

    python3 build.py
    for t in core planning phase2 mc phase3 synthesis tradeoff clients; do node tests/test_$t.js | tail -1; done

Testes de navegador (precisam de Playwright e de `src/assets`, que já traz Chart.js, html2pdf e as fontes):

    NODE_PATH=$(npm root -g) node tests/browser/flow.js         # etapas, diagnóstico final, IPS e aceite
    NODE_PATH=$(npm root -g) node tests/browser/clients.js      # vários clientes, backup, senha, ITCMD por faixas, crédito
    NODE_PATH=$(npm root -g) node tests/browser/trade.js        # meta com o aporte: exploração, adoção, IPS, versões, backup
    NODE_PATH=$(npm root -g) node tests/browser/functional.js   # fases 1 e 2
    NODE_PATH=$(npm root -g) node tests/browser/functional3.js  # fase 3
    NODE_PATH=$(npm root -g) node tests/browser/pages.js        # site do GitHub Pages: CSP, offline, PWA, backup

## Hospedagem gratuita

Veja [HOSPEDAGEM.md](HOSPEDAGEM.md): publicação no GitHub Pages em `assetplanning.elizeumanicoba.com.br`, uso no celular, atualização e cuidados com os dados.

## Avisos

Material educativo e de apoio ao planejamento. Tabelas do IRPF e alíquotas de ITCMD são estimativas de fontes
secundárias: valide antes de usar com clientes. Nenhum módulo recomenda produto ou valor mobiliário.
