# Project memory

## Product intent & audience

- Produto: "Meu Financeiro" (nome provisório) — ferramenta de controle financeiro inteligente, não uma planilha digital.
- Objetivos: mostrar para onde o dinheiro vai, identificar gastos desnecessários, controlar compromissos futuros e apoiar melhores decisões.
- Foco em simplicidade de funcionamento com aparência profissional.
- Público: usuário de finanças pessoais no Brasil (valores em R$, datas dia/mês, interface em português).

## Brand personality & voice

- Profissional, confiante e acolhedora; linguagem acessível, sem jargão financeiro pesado.
- Tom orientado a decisões: ajudar o usuário a entender e agir, não só registrar.

## Visual design & UX direction

- Base existente reaproveitada: tela de login, cadastro e painel esqueleto (hoje "Marketplace Intelligence"), a serem renomeados/adaptados para Meu Financeiro.
- Navegação lateral limpa: Resumo, Lançamentos, Compromissos, Contas, Categorias.
- Painel-resumo como coração do app: saldo total, entradas/saídas do mês, comparação com mês anterior, despesas por categoria em gráfico, destaque dos maiores gastos.
- Alertas inteligentes: assinaturas recorrentes, categorias em crescimento, pequenos gastos frequentes; visão de fluxo de caixa futuro somando compromissos.
- Compromissos futuros: vencimentos de hoje, atrasados e próximos 7 dias em destaque; recorrentes mensais; conversão de compromisso em lançamento efetivado.
- Lançamentos: formulário rápido (valor, data, descrição, categoria, conta), busca/filtros, parcelamentos no cartão, marcação pago/recebido, editar/excluir.
- Responsivo (celular e desktop), confirmações ao salvar e mensagens de erro amigáveis.

## Decisions, constraints & rationale

- Reaproveitar a autenticação e o esqueleto de painel já existentes para acelerar o desenvolvimento.
- Dados financeiros isolados por usuário (proteção por dono do registro) — recomendado e proposto.
- Categorias padrão pré-criadas para novos usuários (moradia, alimentação, transporte, lazer, saúde etc.), editáveis depois.
- Escopo proposto para v1: lançamentos, categorias, contas/cartões, compromissos futuros, resumo com gráficos e alertas de gastos desnecessários.

## Open questions & assumptions

- O Meu Financeiro substitui totalmente o projeto atual (Marketplace Intelligence) ou convive com ele?
- Uso pessoal (single-user simplificado) ou multiusuário com contas individuais? (Assunção de trabalho: multiusuário com dados isolados.)
- Escopo da v1 confirmado? Sugestões extras levantadas e ainda sem resposta: metas de economia, importação de extrato.