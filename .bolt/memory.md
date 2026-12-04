# Project memory

## Product intent & audience

- Produto: "Meu Financeiro" — ferramenta de controle financeiro inteligente, não uma planilha digital.
- Objetivos: mostrar para onde o dinheiro vai, identificar gastos desnecessários, controlar compromissos futuros e apoiar melhores decisões.
- Foco em simplicidade de funcionamento com aparência profissional.
- Público: usuário de finanças pessoais no Brasil (valores em R$, formatação brasileira, interface em português).
- Existe uma prévia conceitual aprovada (valores fictícios) que serve de referência para a proposta visual e funcional.

## Brand personality & voice

- Profissional, confiante e acolhedora; linguagem acessível, sem jargão financeiro pesado.
- Tom orientado a decisões: ajudar o usuário a entender e agir, não só registrar.

## Visual design & UX direction

- Interface escura, elegante, alto contraste — baseada na prévia conceitual enviada pelo usuário.
- Cores semânticas: verde para receitas/saldo positivo; vermelho para despesas; laranja para pendências/próximos vencimentos; azul para elementos de apoio e distribuição de gastos.
- Navegação lateral simples: Resumo, Lançamentos, Compromissos, Contas, Categorias; menu compacto e cartões empilhados no celular.
- Painel-resumo com 4 indicadores principais: saldo disponível, despesas do mês, receitas do mês, despesas pendentes.
- Distribuição de gastos por categoria em barras visuais (como na prévia), destaque das maiores categorias e comparação com mês anterior.
- Área de próximos compromissos com destaque para vencidos, de hoje e próximos dias; avisos simples sobre excessos (categoria crescendo, gastos pequenos acumulados).
- Estados vazios claros; confirmações amigáveis ao salvar/editar/excluir/marcar como pago; erros sem mensagens técnicas.
- Responsivo (celular e desktop).

## Decisions, constraints & rationale

- Substituir completamente a identidade "Marketplace Intelligence" pela do Meu Financeiro; reaproveitar autenticação e esqueleto de painel já existentes (adaptando textos).
- Prévia conceitual com valores fictícios serve apenas de referência — dados reais persistidos, nunca fictícios em produção.
- Dados financeiros isolados por usuário (proteção por dono do registro).
- Categorias padrão pré-criadas (moradia, alimentação, transporte, saúde, lazer etc.), editáveis.
- Escopo v1 planejado: lançamentos (com recorrentes e parcelamentos reservados), categorias, contas/cartões com saldos individuais e total consolidado, compromissos futuros com impacto no saldo futuro, resumo com gráficos e alertas.
- Lançamentos: busca e filtros por período/categoria/conta/tipo; situações pago/pendente; edição e exclusão com confirmação.

## Open questions & assumptions

- A prévia representa a aparência definitiva desejada (escura, uso individual, painel compacto)? Aguardando confirmação.
- v1 exclusivamente para finanças pessoais, sem equipes/organizações?
- Parcelamentos, metas de economia e importação de extrato entram na v1 ou ficam para etapa posterior? (Plano reserva espaço para parcelamentos; metas e importação pendentes.)
- Uso multiusuário com dados isolados assumido como premissa de trabalho.