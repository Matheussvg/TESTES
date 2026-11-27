# Voo HZ 737 — Etapa 1: o avião (Análise de Risco)

Jogo em primeira pessoa no navegador para 22+ jogadores ao mesmo tempo, baseado nos acidentes reais do Boeing 737 MAX (Lion Air 610 e Ethiopian 302).

## Modo ADMIN
No lobby, clique em **★ Criar sala como ADMIN**. O admin não joga e não conta no "Pronto": ele observa e controla a partida.
- Câmeras (teclas 1 a 6): visão geral, frente, fundo, avião por fora / mar, submarino em baixo e em cima, fundo do mar, **câmera livre** (WASD, Espaço/C, arrastar o mouse) e **olhos de um jogador** (clique no nome na lista ou use ◀ ▶).
- Botões: pular cena, ir para a Etapa 2, todos para o submarino, voltar ao lobby.
- A lista à direita mostra o que cada jogador está fazendo.

## Como rodar na sala
1. Instale o Node.js 18+ no PC do professor (ou no seu).
2. Nesta pasta:
   ```
   npm install
   npm run build
   npm start
   ```
3. O terminal mostra o endereço da rede, por exemplo `http://192.168.0.10:3000`. Cada aluno abre esse endereço no PC dele, digita o nome e entra na mesma sala.
4. O primeiro a entrar é o comandante ★ e aperta **Decolar**.
5. Opcional: abra no projetor e use **Modo telão**.

Para jogar pela internet, publique no Render (Web Service, build `npm install && npm run build`, start `npm start`).

## Controles (só uma tecla!)
- **W A S D**: andar · **Shift**: correr · **Mouse**: olhar (clique na tela para prender o mouse)
- **E**: usar. Cada equipe tem um **círculo da sua cor no chão**. Entrou no círculo, usa o E.

## Tarefas da Etapa 1 (avião)
| Equipe | Tarefa |
|---|---|
| SENSORES | No painel dos sensores, **digitar o valor do sensor que está mentindo** (o telão mostra os dois) · no RÁDIO, **digitar MAYDAY MAYDAY MAYDAY** |
| COMPENSADOR | Segurar E no MANCHE. A força acaba (~8 s) e a equipe precisa **revezar** |
| MANETES | Apertar E e acertar uma **sequência de 8 setas** (errou, volta do começo) |
| CHAVES DE CORTE | Uma **dupla fixa** (o jogo escolhe 2 pessoas). As 2 chaves ficam lado a lado no PAINEL DAS CHAVES. O código de cada um aparece **só na tela do parceiro**, então eles falam o código um para o outro, destravam e **seguram E juntos** por 3 s. Só avança com os dois dentro do círculo |
| RODA MANUAL | **Alternar Q e E** bem rápido. Com o MCAS ainda ligado a roda ajuda pouco; depois do corte, todos vão para ela e **alternam Q e E** bem rápido até o nariz voltar ao verde |

**Nenhuma tarefa trava outra:** as equipes trabalham ao mesmo tempo, na ordem que quiserem. Para vencer, as 4 precisam estar feitas (diagnóstico, chaves, manetes e rádio) e o nariz no verde.

O avião sempre perde altura e a tela mostra "mar em ~XX s". Uma turma organizada vence em 1 a 1,5 minuto. Se demorar mais que isso, o avião cai no mar e o jogo leva para a Etapa 2.

## Etapa 2 — o mar e o submarino (se o avião cair)
1. **A porta abre:** uma cena mostra o avião boiando, a porta abrindo e o escorregador.
2. **Nado:** todos nadam em primeira pessoa até o **submarino**, marcado por uma luz verde a uns 48 m. As barbatanas do megalodon e da orca circulam e empurram quem passar perto. O submarino fecha quando todos entram ou depois de 75 s.
3. **Dentro do submarino (2 andares, ligados por uma escada):**
   - **Sem ordem:** cada um faz os consertos e a defesa na ordem que quiser.
   - **Andar de baixo:** MOTOR, BOMBA D'ÁGUA, BATERIA, LEME e CASCO. **Andar de cima:** SONAR, OXIGÊNIO, ELÉTRICA e as 2 TORRETAS. A seta mostra quando é preciso subir ou descer a escada.
   - **Consertos (a maioria):** cada um recebe uma missão numa estação. Aperte **E** e **digite o código** ou **acerte a sequência de setas**. Ao terminar, você recebe uma missão nova.
   - **Defensores (2 jogadores):** aperte **E** na TORRETA 1 ou 2. As torretas ficam em cúpulas no topo do casco e **giram 360°**: as duas enxergam o megalodon e a orca, e setas na borda da tela mostram onde cada bicho está. O mouse mira e o clique (ou Espaço) atira. São **3 mísseis**, e para recarregar aperte **E** e digite **recarregar**. **Q** sai da torreta.
   - O **megalodon** e a **orca** têm **100 de vida**, e cada míssil acerta **10**. Cada acerto também atrasa o próximo ataque.
   - **Golpes fortes:** cada golpe derruba todo mundo por um instante, apaga as luzes, interrompe quem está consertando e **desfaz 3 consertos**.
   - **4 golpes de cada** (megalodon **e** orca) e o submarino afunda. Matar um dos bichos antes do 4º golpe dele salva o casco. Se o conserto terminar antes, aparece a mensagem laranja **VOCÊS SOBREVIVERAM!**.

O comandante pode pular direto para a Etapa 2 pelo lobby ("Pular para a Etapa 2") ou depois de uma vitória.

## Arquivos
- `src/sim.js`: regras e física do voo (servidor e modo treino usam o mesmo código)
- `src/layout.js`: planta do interior (11 m x 32 m) e os círculos das estações
- `src/sim.js` → `TUNING`: altitude inicial, força do MCAS e tempos das tarefas (dificuldade)
- `src/plane.js`: modelo 3D do 737 MAX
- `src/cabin.js`: interior, estações e avatares
- `src/world.js`: céu, mar e nuvens
- `src/main.js`: primeira pessoa, HUD e rede
- `src/sub.js`, `src/sea.js`, `src/play2.js`: Etapa 2 (dados, cenários 3D e controles)
- `server.js`: servidor multiplayer (Socket.IO)
