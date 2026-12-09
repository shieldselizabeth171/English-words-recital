# Third-Party Notices

LexiContext (词境) is licensed under the **GNU General Public License v3.0 (GPL-3.0)** (see `LICENSE`).

This project incorporates or derives data and libraries from the following open-source projects:

- **ECDICT** (`skywind3000/ECDICT`) — MIT License  
  Used for the built-in English-Chinese bilingual dictionary core, phonetics, corpus frequency ranks, and inflection/lemmatization mapping (`public/data/dict-core.json`, `public/data/lemma-map.json`).
- **qwerty-learner** (`RealKai42/qwerty-learner`) — GNU GPLv3  
  Exam syllabus wordbook headword lists used to build the 7 built-in exam wordbooks (`public/data/wordbooks/*.json`).
- **ts-fsrs** (`open-spaced-repetition/ts-fsrs`) — MIT License  
  Free Spaced Repetition Scheduler (FSRS) algorithm powering scientific memory review scheduling.
- **React, Vite, Tailwind CSS, idb, Lucide Icons, pako, vite-plugin-pwa** — MIT / ISC Licenses.

## User-Imported Dictionaries
This repository does **not** redistribute any copyrighted commercial dictionaries (such as *New Oxford English-Chinese Dictionary*). Users may optionally import their own lawfully obtained dictionary files locally into browser IndexedDB for personal study.
