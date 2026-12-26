# Chess Coach 360° Pro (Locale)

Applicazione locale completa stile **Chess.com Diamond** con **Stockfish 19 Nativo**, **Gemini AI Coach**, **pack puzzle Lichess CC0**, **Opening Explorer** e **Spaced Repetition** (solo analisi post-partita, zero rischi Fair Play).

## Funzionalità principali
- **Stockfish 19 Nativo + WASM Fallback**:
  - Eseguibile nativo Windows multi-thread in `engines/` (5–10× più veloce di WASM, fino a profondità `d20`).
  - Selezionabile in qualsiasi momento dall'header (`SF19` ↔ `WASM`).
- **Partite Chess.com + Import PGN**:
  - Carica fino a 150 partite recenti (6 mesi), analisi batch **Analizza ultime 5**, commento AI automatico e import PGN manuale.
- **Game Review Pro**:
  - **Game Rating (Elo stimato partita)**, **Blunder Radar** su ogni errore, **pezzi catturati & vantaggio materiale (`+3`)**.
  - **Notazione Italiana (`C, A, T, D, R`) / Inglese (`N, B, R, Q, K`)** selezionabile nell'header.
  - **Tasto destro sulla scacchiera** per evidenziare caselle e disegnare frecce personalizzate (Shift/Alt per altri colori).
  - Shortcut tastiera: `←/→`, `Home/End`, `Spazio` (play/pausa), `F` (ruota), `B` (miglior mossa), `A` (frecce motore).
  - Commenti Gemini **Momenti chiave** e **Tutte le mosse**, salvataggio permanente di ogni spiegazione ed **Esporta PGN annotato**.
- **Insights & Blunder Radar**:
  - Classifica automatica del *perché sbagli* (*Pezzi lasciati indifesi, Catture gratis mancate, Matto mancato, Forchette/Tattiche subite, Scambi sfavorevoli, Errori apertura/finale*).
  - Andamento **Rating** (Rapid/Blitz/Bullet), **Precisione %**, **Game Rating medio**, gestione tempo, repertorio aperture e **Piano di Miglioramento Coach AI** salvato.
- **Puzzle Lichess CC0 + Spaced Repetition + Puzzle Rush**:
  - **36 puzzle curati verificati** + **Puzzle del Giorno Lichess** + **pack scaricabile di centinaia di puzzle Lichess CC0 (400–1650 Elo)**.
  - **Ripetizione spaziata** sui tuoi errori reali (`Box 0→4`, intervalli `1 / 3 / 7 / 21 giorni`).
  - **Puzzle Rush (3 min / 3 vite)** con pescaggio casuale crescente dall'intera libreria.
- **Accademia**:
  - **Opening Explorer & Trainer** costruito sul tuo storico reale Chess.com (esplora l'albero o allenati contro le risposte pesate dei tuoi avversari).
  - **6 lezioni interattive guidate** + **Generatore di Lezioni AI con Gemini**.
  - **Sparring vs CoachBot Adattivo** (400–1600 Elo) con barra materiale e salvataggio diretto nel Game Review.

## Come avviare
- **Windows:** doppio click su `avvia.bat` → apre `http://localhost:3001`.
- **Reinstallare Stockfish nativo:** `node scripts/install-native-stockfish.mjs`
- **Verificare puzzle e lezioni curati:** `node scripts/verify-puzzles.mjs`
