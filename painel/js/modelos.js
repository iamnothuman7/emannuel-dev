'use strict';
/*
  Modelos de contrato. Variáveis entre {{chaves}} são preenchidas ao gerar.
  Variáveis: contratada, contratada_qualificacao, contratante, contratante_qualificacao,
  objeto, escopo, valor, valor_extenso, pagamento, prazo, inicio, foro, cidade, data_extenso, pix, validade.
  O texto pode ser editado em Configurações > Modelos de contrato.
  Importante: são modelos de partida; revise com um advogado antes do uso em casos sensíveis.
*/
const MODELOS_PADRAO = {
  site: {
    nome: 'Desenvolvimento de site',
    texto: `## Partes
**CONTRATANTE:** {{contratante_qualificacao}}.

**CONTRATADA:** {{contratada_qualificacao}}.

As partes acima celebram o presente Contrato de Prestação de Serviços de Desenvolvimento de Site, que se regerá pelas cláusulas a seguir.

## Cláusula 1 — Objeto
1. A CONTRATADA prestará à CONTRATANTE os serviços de planejamento, design e desenvolvimento de **{{objeto}}**, conforme o escopo abaixo:

{{escopo}}

## Cláusula 2 — Prazo
1. Os serviços serão executados no prazo de **{{prazo}}**, contado a partir {{inicio}}, desde que a CONTRATANTE entregue os conteúdos, acessos e aprovações necessários.
2. Atrasos no envio de materiais ou aprovações pela CONTRATANTE prorrogam o prazo pelo mesmo período.

## Cláusula 3 — Valor e forma de pagamento
1. Pelos serviços, a CONTRATANTE pagará o valor total de **{{valor}} ({{valor_extenso}})**.
2. Forma de pagamento: {{pagamento}}
3. Pagamentos poderão ser feitos por PIX ({{pix}}) ou outro meio acordado por escrito. O atraso implicará multa de 2% e juros de 1% ao mês sobre o valor devido.

## Cláusula 4 — Etapas e aprovações
1. O projeto seguirá as etapas de diagnóstico, protótipo, desenvolvimento, revisão e publicação.
2. Estão incluídas até **duas rodadas de ajustes** por etapa. Ajustes adicionais ou novas funcionalidades serão orçados à parte.
3. A ausência de manifestação da CONTRATANTE em 5 (cinco) dias úteis após a entrega de uma etapa será considerada aprovação.

## Cláusula 5 — Obrigações da CONTRATADA
- Executar os serviços com qualidade técnica, boas práticas de acessibilidade, desempenho e segurança;
- Manter a CONTRATANTE informada sobre o andamento do projeto;
- Entregar o site publicado e funcional no domínio indicado pela CONTRATANTE.

## Cláusula 6 — Obrigações da CONTRATANTE
- Fornecer textos, imagens, logotipos e informações com direito de uso;
- Efetuar os pagamentos nas datas acordadas;
- Arcar com custos de domínio, hospedagem e serviços de terceiros, salvo acordo diverso.

## Cláusula 7 — Propriedade e direitos de uso
1. Após a quitação integral, a CONTRATANTE terá direito de uso do site e de seus conteúdos.
2. A CONTRATADA poderá mencionar o projeto em seu portfólio, sem divulgar informações confidenciais.
3. Componentes, bibliotecas e códigos de uso geral da CONTRATADA permanecem de sua titularidade, licenciados para uso no projeto.

## Cláusula 8 — Confidencialidade e dados pessoais
1. As partes manterão sigilo sobre informações recebidas em razão deste contrato.
2. O tratamento de dados pessoais observará a Lei nº 13.709/2018 (LGPD).

## Cláusula 9 — Rescisão
1. Este contrato pode ser rescindido por qualquer das partes mediante aviso prévio por escrito de 15 (quinze) dias.
2. Em caso de rescisão, serão devidos os valores correspondentes às etapas já executadas.

## Cláusula 10 — Foro
Fica eleito o foro da comarca de **{{foro}}** para dirimir questões oriundas deste contrato.

E, por estarem de acordo, as partes assinam este instrumento.

{{cidade}}, {{data_extenso}}.`,
  },

  sistema: {
    nome: 'Sistema sob medida / software',
    texto: `## Partes
**CONTRATANTE:** {{contratante_qualificacao}}.

**CONTRATADA:** {{contratada_qualificacao}}.

As partes acima celebram o presente Contrato de Desenvolvimento de Software sob Medida, nos termos a seguir.

## Cláusula 1 — Objeto
1. O objeto deste contrato é o desenvolvimento de **{{objeto}}**, conforme o escopo funcional abaixo:

{{escopo}}

2. Funcionalidades não descritas acima não fazem parte deste contrato e, se solicitadas, serão tratadas como mudança de escopo.

## Cláusula 2 — Metodologia e prazo
1. O desenvolvimento ocorrerá em ciclos, com entregas parciais para validação.
2. O prazo estimado é de **{{prazo}}**, contado a partir {{inicio}}.
3. O prazo fica suspenso enquanto houver pendência de informação, acesso ou aprovação por parte da CONTRATANTE.

## Cláusula 3 — Valor e pagamento
1. O valor total é de **{{valor}} ({{valor_extenso}})**.
2. Forma de pagamento: {{pagamento}}
3. Chave PIX para pagamento: {{pix}}. Atrasos sujeitam-se a multa de 2% e juros de 1% ao mês.

## Cláusula 4 — Mudanças de escopo
1. Pedidos de alteração serão avaliados e, quando impactarem prazo ou valor, formalizados por aditivo ou proposta complementar antes da execução.

## Cláusula 5 — Homologação e aceite
1. Cada entrega será disponibilizada em ambiente de testes para homologação.
2. A CONTRATANTE terá 5 (cinco) dias úteis para apontar falhas; não havendo apontamentos, a entrega será considerada aceita.

## Cláusula 6 — Garantia
1. A CONTRATADA corrigirá sem custo falhas de funcionamento do que foi entregue, relatadas em até **90 (noventa) dias** após o aceite final.
2. A garantia não cobre mau uso, alterações feitas por terceiros, falhas de infraestrutura contratada pela CONTRATANTE ou novas funcionalidades.

## Cláusula 7 — Propriedade intelectual
1. Após a quitação integral, a CONTRATANTE receberá licença de uso perpétua do sistema para suas atividades.
2. Bibliotecas, frameworks e componentes reutilizáveis da CONTRATADA permanecem de sua titularidade.
3. A entrega do código-fonte, quando aplicável, ocorrerá após a quitação integral.

## Cláusula 8 — Infraestrutura
1. Custos de servidores, domínios, licenças de terceiros e serviços externos são de responsabilidade da CONTRATANTE, salvo disposição em contrário.

## Cláusula 9 — Proteção de dados (LGPD)
1. As partes cumprirão a Lei nº 13.709/2018. A CONTRATANTE atua como controladora e a CONTRATADA como operadora dos dados pessoais tratados no sistema.
2. A CONTRATADA adotará medidas técnicas razoáveis de segurança e comunicará incidentes relevantes de que tiver conhecimento.

## Cláusula 10 — Confidencialidade
As partes manterão sigilo sobre informações técnicas, comerciais e estratégicas trocadas, durante a vigência e por 2 (dois) anos após o término deste contrato.

## Cláusula 11 — Rescisão
1. Qualquer parte poderá rescindir este contrato com aviso prévio por escrito de 15 (quinze) dias.
2. Serão devidos os valores proporcionais ao que já tiver sido executado.

## Cláusula 12 — Foro
Fica eleito o foro da comarca de **{{foro}}**.

E, por estarem de acordo, as partes assinam este instrumento.

{{cidade}}, {{data_extenso}}.`,
  },

  manutencao: {
    nome: 'Manutenção, hospedagem e suporte mensal',
    texto: `## Partes
**CONTRATANTE:** {{contratante_qualificacao}}.

**CONTRATADA:** {{contratada_qualificacao}}.

As partes celebram o presente Contrato de Manutenção e Suporte Técnico Mensal.

## Cláusula 1 — Objeto
A CONTRATADA prestará serviços contínuos de manutenção, monitoramento e suporte para **{{objeto}}**, incluindo:

{{escopo}}

## Cláusula 2 — Vigência
1. Vigência de 12 (doze) meses a partir {{inicio}}, renovável automaticamente por iguais períodos, salvo manifestação contrária com 30 (trinta) dias de antecedência.

## Cláusula 3 — Valor
1. Mensalidade de **{{valor}} ({{valor_extenso}})**.
2. Forma de pagamento: {{pagamento}}
3. Chave PIX: {{pix}}. O valor poderá ser reajustado anualmente pelo IPCA.
4. Atrasos superiores a 15 (quinze) dias poderão suspender o atendimento até a regularização.

## Cláusula 4 — Atendimento
1. Solicitações serão recebidas pelos canais oficiais da CONTRATADA, em dias úteis, das 8h às 18h.
2. Incidentes que deixem o serviço fora do ar terão prioridade.
3. Novas funcionalidades ou mudanças estruturais não estão incluídas e serão orçadas à parte.

## Cláusula 5 — Responsabilidades
1. A CONTRATADA não responde por indisponibilidades causadas por terceiros (provedores, operadoras, serviços externos) ou por caso fortuito e força maior.
2. A CONTRATANTE deve manter seus dados de acesso em sigilo e informar alterações relevantes.

## Cláusula 6 — Dados e LGPD
O tratamento de dados pessoais observará a Lei nº 13.709/2018, com sigilo e medidas razoáveis de segurança.

## Cláusula 7 — Rescisão
Qualquer parte poderá rescindir este contrato com aviso prévio de 30 (trinta) dias, sem multa, quitados os valores do período utilizado.

## Cláusula 8 — Foro
Fica eleito o foro da comarca de **{{foro}}**.

{{cidade}}, {{data_extenso}}.`,
  },

  comunicacao: {
    nome: 'Comunicação e conteúdo digital',
    texto: `## Partes
**CONTRATANTE:** {{contratante_qualificacao}}.

**CONTRATADA:** {{contratada_qualificacao}}.

As partes celebram o presente Contrato de Prestação de Serviços de Comunicação Digital.

## Cláusula 1 — Objeto
Prestação de serviços de comunicação para **{{objeto}}**, compreendendo:

{{escopo}}

## Cláusula 2 — Vigência
Vigência a partir {{inicio}}, pelo período de **{{prazo}}**, podendo ser renovado por acordo entre as partes.

## Cláusula 3 — Valor
1. Valor de **{{valor}} ({{valor_extenso}})**.
2. Forma de pagamento: {{pagamento}}
3. Chave PIX: {{pix}}.
4. Investimentos em anúncios (mídia paga), impressões e produções externas não estão incluídos e serão pagos diretamente pela CONTRATANTE.

## Cláusula 4 — Aprovação de conteúdo
1. Os conteúdos serão apresentados em calendário para aprovação prévia.
2. A CONTRATANTE é responsável pela veracidade das informações que fornecer.

## Cláusula 5 — Direitos de imagem e autorais
1. A CONTRATANTE autoriza o uso de sua marca, nome e imagens fornecidas exclusivamente para os fins deste contrato.
2. Peças criadas poderão ser usadas pela CONTRATADA em seu portfólio.

## Cláusula 6 — Resultados
A CONTRATADA se compromete com a qualidade e a regularidade das entregas, não garantindo números específicos de alcance, seguidores ou vendas, que dependem de fatores externos.

## Cláusula 7 — Confidencialidade e LGPD
As partes manterão sigilo e observarão a Lei nº 13.709/2018 no tratamento de dados pessoais.

## Cláusula 8 — Rescisão
Rescisão por qualquer parte com aviso prévio de 30 (trinta) dias.

## Cláusula 9 — Foro
Fica eleito o foro da comarca de **{{foro}}**.

{{cidade}}, {{data_extenso}}.`,
  },

  livre: {
    nome: 'Em branco (texto livre)',
    texto: `## Partes
**CONTRATANTE:** {{contratante_qualificacao}}.

**CONTRATADA:** {{contratada_qualificacao}}.

## Cláusula 1 — Objeto
{{objeto}}

{{escopo}}

## Cláusula 2 — Valor
**{{valor}} ({{valor_extenso}})**. {{pagamento}}

## Cláusula 3 — Foro
Foro da comarca de **{{foro}}**.

{{cidade}}, {{data_extenso}}.`,
  },
};
