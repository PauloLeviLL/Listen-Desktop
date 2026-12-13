# Atualização automática

## Preparação (uma vez)
1. `npm run tauri signer generate -- -w ~/.tauri/listen.key`
2. Cole a chave **pública** em `plugins.updater.pubkey` (`src-tauri/tauri.conf.json`).
3. Crie os Secrets `TAURI_SIGNING_PRIVATE_KEY` e `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` e as Variables `VITE_API_BASE_URL` e `VITE_GOOGLE_CLIENT_ID`.
4. Faça backup da chave privada. Sem ela, as instalações existentes não recebem mais atualizações. Nunca a versione.

## Publicar
1. Suba a versão em `src-tauri/tauri.conf.json`.
2. `git tag vX.Y.Z && git push origin vX.Y.Z`
3. Instale e teste o rascunho da release. Depois publique como "latest".

## Recuperação
- Falha de download ou assinatura: o app segue na versão atual.
- Versão com defeito: publique uma correção com número **maior**.
- App não abre: reinstale o instalador da release anterior.

A assinatura do updater não substitui a assinatura de código do Windows (o SmartScreen pode alertar).
