# Project memory

## Product intent & audience

- Produto: "Meu Financeiro" — gestão financeira inteligente para um único usuário (o proprietário), nunca multiusuário/equipes.
- Escopo integrado: finanças pessoais E profissionais, receitas, despesas, contas bancárias, dinheiro em espécie, cartões de crédito, parcelamentos, recorrentes, contas a pagar, orçamentos, metas, patrimônio/saldos, indicadores e relatórios.
- Três perspectivas globais com seletor na navegação: Pessoal, Profissional, Consolidado (unificado sem duplicar movimentações). Todas as telas, cálculos e relatórios respeitam o contexto ativo.
- Transferências entre contas são movimentações internas (não contam como receita/despesa no consolidado); pagamentos de fatura de cartão não duplicam despesas.
- Consolidado soma os dois contextos sem duplicar transferências nem pagamentos internos.
- Público: usuário no Brasil — valores em R$, formatação brasileira, interface em português.

## Brand personality & voice

- Profissional, confiante e acolhedora; linguagem acessível, sem jargão financeiro pesado.
- Tom orientado a decisões: ajudar a entender e agir, não só registrar.

## Visual design & UX direction

- Interface escura, elegante, alto contraste (baseada na prévia conceitual aprovada, valores fictícios apenas de referência visual).
- Cores semânticas: verde (receitas/saldo positivo), vermelho (despesas), laranja (pendências/vencimentos), azul (apoio/distribuição de gastos).
- Navegação lateral com seletor de contexto global (Pessoal/Profissional/Consolidado) sempre visível; menu compacto e cartões empilhados no celular.
- Painel com 4 indicadores no contexto ativo: saldo disponível, receitas do período, despesas do período, despesas pendentes.
- Distribuição de gastos por categoria em barras visuais, destaque das maiores categorias, comparação com período anterior.
- Área de compromissos destacando vencidos, do dia e próximos; alertas: categoria crescendo, gastos pequenos acumulados, orçamento próximo do limite, saldo insuficiente para compromissos futuros.
- Estados vazios claros; confirmações amigáveis (salvar/editar/excluir/pagar/receber/cancelar); erros sem mensagens técnicas. Responsivo (celular, tablet, desktop).

## Decisions, constraints & rationale

- Substituir totalmente a identidade "Marketplace Intelligence" (remover conceitos de marketplace, equipes e organizações); reaproveitar autenticação e esqueleto de painel existentes.
- Cada conta, lançamento, cartão, orçamento e meta é associado ao contexto ativo no momento da criação.
- Contas: banco, espécie, poupança, cartão, outras reservas — com saldo inicial, nome, tipo, cor e contexto; saldo atualiza automaticamente após movimentação confirmada; saldos individuais + total consolidado do contexto.
- Precisão de centavos obrigatória nos cálculos.
- Cartões: limite total/utilizado/disponível, fechamento e vencimento da fatura, fatura atual e próximas.
- Parcelamentos: distribuição automática das parcelas nos meses corretos, sem duplicação. Recorrências: periodicidade e duração configuráveis; alterar/cancelar sem afetar registros já feitos.
- Compromissos pagos/recebidos podem virar movimentações confirmadas.
- Orçamentos por categoria, contexto e período, com avisos de proximidade/excedência.
- Metas com progresso: acumulado, restante e previsão de conclusão. Patrimônio separado por contexto.
- Relatórios: receitas, despesas, evolução de saldo, categorias, cartões, orçamentos, metas, patrimônio — todos respeitando o seletor.
- Dados reais persistidos no banco existente (nunca fictícios em produção), isolados por dono autenticado, com histórico de alterações importantes e confirmação antes de exclusões.
- Categorias padrão pré-criadas (moradia, alimentação, transporte, saúde, lazer etc.), editáveis.
- Validações essenciais: transferências entre contas, parcelamentos, pagamento de cartão, recorrências, contas atrasadas, orçamentos excedidos, visão consolidada.

## Open questions & assumptions

- Uso exclusivamente individual (proprietário único) agora confirmado pelo usuário — premissa fechada.
- Prévia conceitual representa a aparência definitiva desejada? Aguardando confirmação explícita.
- Metas de economia e importação de extrato: fazem parte do plano (metas) ou ficam para etapa posterior? Importação ainda não posicionada.
- Como tratar transferências entre contextos (pessoal ↔ profissional) — regra exata a definir.
- Estrutura de patrimônio (tipos de bens, investimentos informados) ainda sem detalhamento do usuário.