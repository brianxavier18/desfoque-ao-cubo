# 🧊 Desfoque ao Cubo

> Extensão **Manifest V3** para **Opera** e **Google Chrome** — parte da família **ao Cubo**.

Borra automaticamente **CPF, CNPJ, valores em R$, e-mail, telefone e chave Pix (UUID)** em qualquer site antes de prints, gravações ou compartilhamento de tela, com 1 clique ou pelo atalho **`Alt+Shift+B`** (e desfoque manual via **`Alt+Shift+S`** ou clique direito).

![Desfoque ao Cubo - Preview](screenshot-1.png)

---

## ✨ Funcionalidades

- **Print protegido (`Alt+Shift+P` e tecla `PrintScreen`):** borra a página, captura a aba em PNG, copia direto para o clipboard (`Ctrl+V` no WhatsApp/Discord/GitHub, com fallback para download) e desativa o desfoque logo em seguida. *(Obs.: no Windows 11, se a opção de abrir a Ferramenta de Captura pela tecla PrintScreen estiver ligada no sistema, use `Alt+Shift+P`.)*
- **Auto-proteção em chamadas e transmissão de tela:** liga automaticamente quando você compartilha tela no navegador (`getDisplayMedia`) ou está em chamada com áudio ativo no **Google Meet**, **Teams**, **Zoom**, **Discord Web** ou **WhatsApp Web** (com badge `CALL`/`ON` no ícone), desligando sozinho quando a chamada termina.
- **Tokens / API Keys & Termos personalizados:** detecta chaves (`ghp_...`, `sk-...`, `AIza...`, `Bearer ...`) e borra palavras ou nomes cadastrados por você.
- **Overlay não-destrutivo (Shadow DOM + `Range.getClientRects()`):** desenha caixas borradas por cima da página com mesclagem de retângulos na mesma linha e bloqueio de cliques acidentais em links abaixo do overlay — funciona sem quebrar React, WhatsApp Web ou Gmail.
- **Detectores precisos:** valida dígitos verificadores de CPF/CNPJ, exige fronteiras de palavra (evita chaves de acesso de 44 dígitos), contexto de Pix para UUIDs e formatação válida de telefone BR.
- **Modos de revelação:** escolha entre **Clique para revelar** (ideal para gravações/prints) ou **Hover para espiar** (passe o mouse para ler rapidamente no uso diário).
- **Desfoque manual por seleção (`Alt+Shift+S` ou botão direito):** borre qualquer nome, endereço, token ou dado que fuja dos detectores automáticos.
- **Perfis rápidos & Config por domínio:** presets de 1 clique (**Gravação**, **Diário**, **Limpo**), reação ao vivo no slider de blur (`4px`–`16px`) e preferências salvas por site em `chrome.storage.local` (compatível com Opera e Chrome).

> **Limitação conhecida:** texto renderizado dentro de imagens ou `<canvas>` não é detectado (sem OCR no MVP).

---

## 🚀 Como Instalar Localmente (Opera / Chrome / Edge)

1. Baixe ou clone este repositório.
2. No **Opera**, pressione **`Ctrl + Shift + E`** (ou acesse `opera://extensions`).
   - No **Chrome/Edge**, acesse `chrome://extensions` ou `edge://extensions`.
3. Ative o **Modo do desenvolvedor** (*Developer mode*) no canto superior direito.
4. Clique em **Carregar sem compactação** (*Load unpacked*) e selecione a pasta do projeto.
5. Abra [demo/fake-boleto.html](demo/fake-boleto.html) no navegador e pressione **`Alt+Shift+B`** para testar.

### Empacotar `.zip` para as lojas

```bash
node scripts/pack.mjs
```

O pacote pronto para envio na **Opera Add-ons** e **Chrome Web Store** será gerado em `dist/desfoque-ao-cubo-v1.3.1.zip`.

---

## 🧪 Testes

```bash
node --test tests/*.test.mjs
```

---

## 🧊 Família ao Cubo

- **Correção ao Cubo** — Corretor ortográfico + formalizador PT-BR instantâneo
- **Desfoque ao Cubo** — Privacidade instantânea antes de prints e chamadas
- **Calc ao Cubo** — Calculadora inline em qualquer campo de texto
- **Preço ao Cubo** — Câmbio com IOF, horas de trabalho e juros embutidos
- **Silêncio ao Cubo** — Pula-silêncio automático com Web Audio API + notas em Markdown
- **Link ao Cubo** — Raio-X anti-golpe e limpador visual de links
- **Aba ao Cubo** — Fila de leitura efêmera com prazo de validade

---

## 📄 Licença

MIT — veja [LICENSE](LICENSE).
