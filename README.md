# Controle MXQ

App Android que transforma o celular num controle remoto completo para a TV box **MXQ PRO 4K 5G**
(e qualquer TV box Android com depuração ADB), pelo Wi-Fi. Nada é instalado na TV box.

## O que ele faz

| Aba | Função |
|---|---|
| **Controle** | D-pad com OK, Voltar, Início, Recentes, Menu, volume, mudo, play/pause, avançar/voltar, Ajustes, desligar. Segurar as setas ou o volume repete. Segurar OK abre o menu de opções. |
| **Touchpad** | Deslize para navegar, toque para dar OK e segure para abrir o menu, como no controle do Google TV. |
| **Tela** | Mostra a tela da TV no celular (atualização manual ou "ao vivo"). Tocar na imagem clica na TV e arrastar rola. |
| **Apps** | Lista os apps instalados na box e abre o que você tocar. |
| **Teclado** | O que você digita no celular aparece na TV na hora (buscas, senha do Wi-Fi, logins). Também cola texto do celular na TV. |

Além disso, o app **procura a TV no Wi-Fi sozinho**. A busca lista todos os aparelhos da rede e destaca a TV box por:
portas abertas (ADB, Cast, DLNA), nome e fabricante via SSDP/UPnP, nome na rede e MAC
(o MAC da etiqueta da sua MXQ é `A8:22:04:BF:F9:B8`; a leitura do MAC só funciona em celulares com Android 9 ou anterior).
Ela também diz se o controle pela rede da box está **aberto** ou **fechado**.
O app lembra o último IP e, se a conexão cair, reconecta.

## Sem o controle remoto original

Pelo Wi-Fi, o celular só comanda a box se o ADB dela estiver aberto. Muitas MXQ já vêm assim de fábrica.
Se a busca mostrar "fechado", ligue um **mouse ou teclado USB** na box (uma vez só) para ativar a Depuração USB.
Se a box não aparecer na busca, ela ainda não está na sua rede: ligue um **cabo de rede** do roteador nela.

## Como funciona

A box MXQ roda Android com o serviço ADB na porta TCP **5555**. O app implementa o protocolo ADB
direto (sem bibliotecas): conecta e se autentica com uma chave RSA própria. Depois envia comandos como
`input keyevent`, `input text`, `input tap`, `screencap` e `monkey`. É o mesmo mecanismo do `adb connect`
de um PC, só que dentro do celular.

```
app/src/main/java/com/matheus/controlemxq/
├── adb/AdbClient.java   protocolo ADB (CNXN, AUTH, OPEN, WRTE, OKAY, CLSE)
├── adb/AdbKeys.java     chave RSA, assinatura do token, chave pública no formato do adbd
├── Tv.java              conexão, fila de teclas/texto agrupadas, reconexão
├── TouchpadView.java    touchpad por gestos
├── Ui.java              cores e componentes
└── MainActivity.java    telas (conexão + 5 abas)
```

## 1. Gerar o APK (sem instalar nada no PC)

1. Crie um repositório no GitHub (pode ser privado) e envie esta pasta inteira.
2. Abra a aba **Actions** do repositório. O workflow **"Gerar APK"** roda sozinho a cada push e leva uns 3 a 5 minutos.
3. Abra a execução concluída e baixe o artefato **ControleMXQ-apk**. Ele é um .zip com o `ControleMXQ.apk` dentro.

Outra opção: abrir a pasta no **Android Studio** e usar *Build → Build APK(s)*.

## 2. Instalar no celular

Passe o `ControleMXQ.apk` para o celular e abra o arquivo. O Android vai pedir permissão para
"instalar apps desconhecidos". Funciona do Android 6.0 em diante.

## 3. Preparar a TV box (só uma vez)

1. **Configurações → Sobre** (ou "Sobre o dispositivo") e clique **7 vezes** em "Número da versão" / "Build".
2. Volte e entre em **Opções do desenvolvedor**. Ative **Depuração USB**. Em várias MXQ o nome é
   "Depuração ADB", "ADB debugging" ou "Depuração pela rede". Algumas já vêm com ela ligada.
3. Deixe a box e o celular no **mesmo Wi-Fi** (ou a box no cabo do mesmo roteador).

## 4. Conectar

Abra o app e toque em **Procurar a TV na rede**, ou digite o IP. O IP aparece em Configurações → Rede.
Na primeira vez a TV mostra **"Permitir depuração USB?"**. Use o controle original para marcar
**"Sempre permitir deste computador"** e confirmar. Depois disso ela não pergunta mais.

## Limitações

- **Desligar** coloca a box em espera e desliga o Wi-Fi dela. Para religar, use o controle original ou o botão da box.
- No **Teclado**, os acentos viram letras simples (é → e). O comando `input text` do Android só aceita ASCII.
- Na aba **Tela**, vídeos protegidos (Netflix, Prime etc.) podem aparecer pretos, porque o sistema bloqueia a captura.
- Cada comando leva ~0,2–0,5 s na box (o `input` do Android é lento em processadores fracos).
  Teclas seguidas são agrupadas num comando só para compensar.
- Se a box usar ADB com TLS (depuração sem fio do Android 11+ oficial), este app não conecta.
  Nas MXQ genéricas o ADB é o clássico, na porta 5555.

## Segurança

Com a depuração ADB ligada, qualquer aparelho na mesma rede pode **pedir** acesso à box.
Mesmo assim, a TV só aceita quem você autorizou na tela. Desative a depuração se levar a box para uma rede pública.
