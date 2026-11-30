[![Review Assignment Due Date](https://classroom.github.com/assets/deadline-readme-button-22041afd0340ce965d47ae6ef1cefeee28c7c493a6346c4f15d667ab976d596c.svg)](https://classroom.github.com/a/tKcvRIn3)
[![Open in Visual Studio Code](https://classroom.github.com/assets/open-in-vscode-2e0aaae1b6195c2367325f4f02e2d04e9abb55f0b24a779b69b11b9e10269abc.svg)](https://classroom.github.com/online_ide?assignment_repo_id=22906892&assignment_repo_type=AssignmentRepo)
# Desenvolvimento_TCC
Repositório padrão para inicio do desenvovimento de TCC

Ênfase no acompanhamento e desenvolvimento do projeto de TCC 1 (proposta) e 2 (aplicação.

Prezado alunos(as), Tudo bem?

A partir de agora o acompanhamento do desenvolvimento de seu TCC 1 ou 2 será tanto em sala de aula como aqui, com o uso deste recurso. Vocês devem fazer um desenvolvimento contínuo, respeitando as datas das entregas previstas por seu professor.

## Atenção!
Este arquivo deve ser alterado no decorrer do desenvolvimento de seu TCC.

## Implantação (deploy) no Render

O Hydra é publicado como um único serviço Web no Render. O serviço usa Docker
e serve o frontend e a API PHP no mesmo domínio. A configuração está em
[render.yaml](./render.yaml) e a imagem é definida pelo [Dockerfile](./Dockerfile)
da raiz do repositório.

### Publicar o serviço

1. No Render, selecione **New > Blueprint** e conecte este repositório.
2. Confirme o runtime **Docker**, o Dockerfile `./Dockerfile` e o contexto `.`.
   Não configure `yarn start`: o projeto não é uma aplicação Node.
3. Crie um banco MySQL externo e configure no serviço as variáveis
   `DB_HOST`, `DB_USER` e `DB_PASS`. Use também `DB_PORT=3306` e
   `DB_NAME=hydra_db`. As credenciais não devem ser incluídas neste repositório;
   preencha-as no ambiente do serviço no Render.
4. Prepare o banco executando [Hydra.Back/schema.sql](./Hydra.Back/schema.sql)
   antes de testar a aplicação. O schema representa o estado final do banco e
   pressupõe uma base limpa; consulte os comentários do próprio arquivo antes
   de aplicá-lo a um banco que já contenha dados.
5. Configure as demais variáveis de ambiente indicadas em `render.yaml` de
   acordo com os serviços habilitados, como e-mail e integrações. Não publique
   chaves ou tokens no código.
6. Após o deploy, confira a rota de saúde `/api/health`. O Render também usa
   essa rota para verificar se o serviço está respondendo.

O frontend e a API ficam disponíveis no domínio público do serviço. Se alterar
o domínio ou o nome do serviço, revise as URLs `APP_URL` e de webhook em
`render.yaml`. Para executar localmente ou consultar detalhes adicionais,
veja [COMO-RODAR.md](./COMO-RODAR.md).
