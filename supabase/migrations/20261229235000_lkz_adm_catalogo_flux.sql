-- Coloca os sistemas que faltavam no catálogo comercial. Só acrescenta linhas; não cria cobrança nem acesso.
insert into lkz_adm_private.commercial_products(code,name,description,sort_order)
values
 ('LKZ_FLUX','LKZ FluX','Controle financeiro por assinatura',5),
 ('LKZ_ESCALA','LKZ Escala','Geração de escalas de trabalho',80),
 ('LKZ_FUEL','LKZ Fuel','Plataforma para postos de combustível',90)
on conflict(code) do nothing;
