# Archi Studio

Portal de arquitetura que junta, num lugar só, o ciclo de vida das jornadas desenhadas no Archi:

- **Criar jornada**: domínio, nome e as quatro atividades (mapeamento, desenho, curadoria, publicação). O mapeamento pode usar o **Mapa Vivo** (opcional), que captura o processo ao vivo e gera o arquivo para o Archi: [baixar o Mapa Vivo](https://github.com/GabrielBernarde/mapa-vivo-download/releases/latest/download/Mapa-Vivo-Windows.zip).
- **Sustentação**: pedidos de mudança nos desenhos já publicados (por exemplo, quando um setor muda as ferramentas de trabalho). Os nomes dos elementos vêm do modelo publicado.
- **Governança**: lote de solicitações e árvore dinâmica (Projeto → Épico → História → Tarefa → Subtarefa).
- **Desenhos publicados**: os desenhos do repositório do coArchi, atualizados a cada Publish feito no Archi.

## Abrir localmente

Abra `index.html` no navegador. Sem servidor, a página **Desenhos publicados** funciona pelo botão **Conectar ao coArchi** (token) ou abrindo um arquivo `.archimate`.

## Como os desenhos se atualizam

O workflow `.github/workflows/publicar.yml` (**Publicar desenhos**) publica o site no GitHub Pages junto com o modelo do coArchi (`data/modelo.json`):

- a cada push neste repositório;
- a cada 30 minutos (pega os Publish do coArchi; se nada mudou, não republica). O intervalo cabe na franquia gratuita de Actions de repositório privado; em repositório público dá para baixar para 5 minutos;
- na hora, se o repositório do coArchi disparar um `repository_dispatch` do tipo `coarchi-publish` (opcional);
- manualmente, em **Actions → Publicar desenhos → Run workflow**.

Quem está com o site aberto vê a atualização sozinho: a página confere a publicação a cada minuto.

## Modo automático (passo a passo)

1. **Settings → Pages → Source: GitHub Actions.**
2. **Settings → Secrets and variables → Actions → Variables**: crie `COARCHI_REPO` com o repositório do coArchi (ex.: `GabrielBernarde/workplayer-modelo-teste`).
3. Gere uma chave SSH só para isso (sem senha):
   ```powershell
   ssh-keygen -t ed25519 -N '""' -f coarchi-leitura -C archi-studio
   ```
4. No **repositório do coArchi**: **Settings → Deploy keys → Add deploy key**, cole o conteúdo de `coarchi-leitura.pub` e deixe **Allow write access desmarcado** (só leitura).
5. **Neste repositório**: **Settings → Secrets and variables → Actions → Secrets**, crie `COARCHI_DEPLOY_KEY` com o conteúdo de `coarchi-leitura` (a chave privada). Depois apague os dois arquivos da chave do seu computador.
6. Rode **Actions → Publicar desenhos → Run workflow**.

Alternativa ao passo 3–5: secret `COARCHI_TOKEN` com um token fine-grained que tenha **Contents: Read-only** só no repositório do coArchi.

## Modo sem Actions

Na página **Desenhos publicados**, clique em **Conectar ao coArchi** e informe o repositório e um token **fine-grained só de leitura** (Contents: Read-only, apenas no repositório do coArchi). O token fica guardado só no navegador de quem conectou e só é enviado para `api.github.com`. A página confere novos commits a cada minuto.

## Quem consegue ver

O GitHub Pages em conta pessoal **não tem controle de acesso**: quem tiver o link abre o site.

- **Com o modo automático**, os desenhos ficam dentro do site, então qualquer pessoa com o link vê os desenhos.
- **Sem ele**, o site abre para quem tiver o link, mas os desenhos só aparecem para quem conectar com um token que tenha acesso ao repositório do coArchi.

As solicitações (lote e árvore) ficam salvas só no navegador de cada pessoa.
