# ObraStock
Sistema web de almoxarifado para construção civil. Node.js 22.13+, SQLite e JavaScript nativo. Sem dependências npm. Interface responsiva industrial.

## Executar no Windows
1. Instale Node.js 22 LTS (22.13 ou superior) e extraia o ZIP.
2. Abra a pasta no VS Code. No terminal PowerShell, execute:
```powershell
Copy-Item .env.example .env
notepad .env
```
Troque ADMIN_PASSWORD por uma senha forte exclusiva de pelo menos 12 caracteres. Salve e execute:
```powershell
node --env-file=.env server.js
```
Abra http://localhost:3000 e entre com o usuário e senha configurados. A senha inicial só é usada na criação do banco. Cadastre obras, materiais e depois entradas. Não publique o arquivo .env.

## GitHub
Crie um repositório vazio e execute na pasta: `git init`, `git add .`, `git commit -m "Versão inicial"`, `git branch -M main`, `git remote add origin URL_DO_REPOSITORIO`, `git push -u origin main`. Se já existir README remoto, clone primeiro e copie os arquivos para a pasta clonada.

## Hospedagem online
Use um serviço que execute Docker e ofereça disco persistente, por exemplo Render (plano com disco persistente). Crie um Web Service ligado ao repositório, selecione Docker, configure um disco persistente montado em /data e variáveis ADMIN_USER, ADMIN_PASSWORD (segredo), DATA_DIR=/data, SECURE_COOKIE=true. Use HTTPS e health check /api/health. Não use GitHub Pages para o servidor. Não use armazenamento efêmero. Execute uma única instância; SQLite não foi projetado aqui para múltiplas réplicas. O provedor pode cobrar pela hospedagem. Faça backup consistente do banco SQLite (com o serviço parado, copie a pasta de dados inteira) e teste restauração.

## Recursos e limites
Cadastro e edição de materiais, cadastro de obras e fornecedores, saldo por obra, entradas/saídas, transferência atômica, inventário, histórico, auditoria, três perfis de acesso, relatórios CSV compatíveis com Excel e impressão/salvar PDF pelo navegador. Fase, bloco, apartamento, responsável e nota fiscal são registrados como texto no detalhe da movimentação; não há cadastro relacional desses campos. Custo é cadastral, não custo médio contábil. Estoque mínimo é por material em cada obra. Não há exclusão de registros, recuperação de senha ou integração fiscal. Antes de uso real, revise permissões, backups, segurança e requisitos da empresa. Não use dados reais em demonstrações públicas.
