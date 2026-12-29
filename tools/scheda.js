/* Scheda personaggio compilabile: definisce il tag <nb-scheda>.
   build-manual.mjs lo inserisce in index.html; il tag va scritto nel markdown dove serve.
   La stessa funzione di layout disegna la versione modificabile (con i [+]) e il PNG salvato (senza).
   La scheda resta nel browser: un JSON in IndexedDB, riscritto a ogni modifica e riletto all'apertura. */
(() => {
  const L = 180, A = 50, PASSO = 200;      // riquadro (larghezza, altezza) e distanza tra le colonne
  const STACCO = 20, RIGA = 92;            // spazio extra attorno ai separatori verticali; distanza tra le righe dell'albero
  const PIU = 40, POSTO_PIU = 60;          // lato del [+] e larghezza della sua colonna
  const MARGINE = 28, SCALA_MIN = .72;
  const FONT = 'system-ui,-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif';

  const TIPI = {
    nome: { nome: 'Nome del personaggio', nuovo: 'Nome del personaggio' },
    archetipo: { nome: 'Archetipo', nuovo: 'Archetipo', fondo: '#fcdad8', bordo: '#d64541' },
    lezione: { nome: 'Lezione', nuovo: 'Nuova Lezione', fondo: '#e9dff8', bordo: '#7a5bb5' },
    fondamentale: { nome: 'Fondamentale', nuovo: 'Nuovo Fondamentale', fondo: '#fff1c2', bordo: '#d9a300', figlio: 'abilita' },
    abilita: { nome: 'Abilità', nuovo: 'Nuova Abilità', fondo: '#def1e0', bordo: '#3c9a4b', figlio: 'specializzazione' },
    specializzazione: { nome: 'Specializzazione', nuovo: 'Nuova Specializzazione', fondo: '#dbe8fb', bordo: '#3f78c9' },
    sventura: { nome: 'Sventura', nuovo: 'Nuova Sventura', fondo: '#2b2b2d', bordo: '#2b2b2d', testo: '#fff' },
  };

  const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  // I caratteri di controllo renderebbero l'SVG non valido
  const pulisci = s => s.replace(/[\u0000-\u001f\u007f\ufffe\uffff]/g, ' ').replace(/\s+/g, ' ').trim();

  const VERSIONE = 1;
  const schedaVuota = () => ({ nome: '', archetipo: [], lezioni: [], fondamentali: [], sventure: [] });
  const inJson = dati => JSON.stringify({ versione: VERSIONE, dati });
  // Ricostruisce i dati tenendo solo ciò che il widget sa disegnare; lancia un errore se il JSON non è una scheda
  const daJson = json => {
    const { versione, dati } = JSON.parse(json);
    if (versione !== VERSIONE || !dati || typeof dati !== 'object') throw new Error('Formato della scheda non riconosciuto');
    const testo = v => typeof v === 'string' ? pulisci(v) : '';
    const lista = (v, tipo) => (Array.isArray(v) ? v : []).filter(t => testo(t?.nome)).map(t => {
      const { figlio } = TIPI[tipo];
      return { nome: testo(t.nome), figli: figlio ? lista(t.figli, figlio) : [] };
    });
    return {
      nome: testo(dati.nome),
      archetipo: lista(dati.archetipo, 'archetipo').slice(0, 1),
      lezioni: lista(dati.lezioni, 'lezione'),
      fondamentali: lista(dati.fondamentali, 'fondamentale'),
      sventure: lista(dati.sventure, 'sventura'),
    };
  };

  // IndexedDB ridotto a leggi/scrivi. La connessione resta aperta, così l'ultima scrittura parte anche mentre la pagina si chiude.
  const archivio = (() => {
    let connessione;
    const connetti = () => connessione ??= new Promise((ok, no) => {
      setTimeout(() => no(new Error('IndexedDB non risponde')), 3000);
      const r = indexedDB.open('new-beginning', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('schede');
      r.onerror = () => no(r.error);
      r.onsuccess = () => {
        const db = r.result;
        db.onclose = () => { connessione = null; };
        db.onversionchange = () => { db.close(); connessione = null; };
        ok(db);
      };
    });
    const esegui = async (modo, richiesta) => {
      const tx = (await connetti()).transaction('schede', modo);
      return new Promise((ok, no) => {
        const r = richiesta(tx.objectStore('schede'));
        tx.oncomplete = () => ok(r.result);
        tx.onabort = () => no(tx.error);
        tx.commit?.();
      });
    };
    return {
      leggi: chiave => esegui('readonly', s => s.get(chiave)),
      scrivi: (chiave, json) => esegui('readwrite', s => s.put(json, chiave)),
    };
  })();
  // Nota sotto la scheda
  const NOTE = {
    ok: 'La scheda si salva da sola in questo browser, ma cancellando la cronologia o i dati dei siti puoi perderla: scarica il PNG per tenerne una copia.',
    guasto: '⚠️ Non riesco a salvare la scheda in questo browser: ricaricando la pagina perderai le modifiche.',
    illeggibile: '⚠️ Non riesco a leggere la scheda salvata: ne ho messo da parte una copia nel browser e sono ripartito da una vuota.',
  };

  const penna = document.createElement('canvas').getContext('2d');
  const misura = (t, corpo, peso) => { penna.font = `${peso} ${corpo}px ${FONT}`; return penna.measureText(t).width; };

  // Manda a capo; con "spezza" divide anche le parole più larghe del riquadro
  const aCapo = (testo, corpo, max, spezza) => {
    const righe = [];
    let r = '';
    for (const parola of testo.split(' ')) {
      const prova = r ? r + ' ' + parola : parola;
      if (misura(prova, corpo, 600) <= max) { r = prova; continue; }
      if (r) righe.push(r);
      r = parola;
      if (spezza && misura(r, corpo, 600) > max) {
        const lettere = [...r];
        r = '';
        for (const c of lettere) {
          if (r && misura(r + c, corpo, 600) > max) { righe.push(r); r = ''; }
          r += c;
        }
      }
    }
    return [...righe, r];
  };
  // Il corpo più grande con cui il testo entra nel riquadro
  const adatta = testo => {
    const max = L - 20;
    for (let corpo = 16; corpo > 8; corpo--) {
      const righe = aCapo(testo, corpo, max);
      if (righe.length * corpo * 1.2 <= A - 8 && righe.every(r => misura(r, corpo, 600) <= max)) return { corpo, righe };
    }
    return { corpo: 8, righe: aCapo(testo, 8, max, true) };
  };

  // Regola di P1: il Livello è il numero di tratti, Archetipo e Lezioni inclusi (le Sventure non sono tratti)
  const contaTratti = lista => lista.reduce((n, t) => n + 1 + contaTratti(t.figli), 0);
  const livello = d => contaTratti([...d.archetipo, ...d.lezioni, ...d.fondamentali]);
  // "Nome - LV 7"; il livello compare dal primo tratto in poi
  const titolo = (dati, modifica) => {
    const lv = livello(dati);
    return [dati.nome || (modifica ? TIPI.nome.nome : ''), lv ? `LV ${lv}` : ''].filter(Boolean).join(' - ');
  };

  /* Decide dove sta ogni cosa. Riga 0: Archetipo in (0,0), Lezioni da (0,1). Poi l'albero: il primo figlio
     sta sotto al genitore (i+1,j), i fratelli a destra, e ogni ramo riserva le colonne che gli servono.
     In fondo le Sventure. */
  const disponi = (dati, modifica) => {
    const riquadri = [], piu = [], linee = [], separatori = [];
    let destra = PASSO * 3, y = MARGINE;
    const segna = x => { destra = Math.max(destra, x); };
    const riquadro = (tipo, lista, nodo, x, y) => { riquadri.push({ tipo, lista, nodo, x, y }); segna(x + L); };
    const aggiungi = (tipo, lista, x, y, modo, padre) => {
      piu.push({ tipo, lista, x, y, modo, padre });
      segna(x + (modo === 'coda' ? PIU : L));
    };
    const verticale = (x, y1, y2) => separatori.push([x, y1, x, y2]);
    const orizzontale = () => { separatori.push([0, y, null, y]); y += 22; };
    // Tratti uno accanto all'altro, con il [+] in coda (con la scritta, se la fila è vuota)
    const fila = (tipo, lista, x) => {
      lista.forEach(n => { riquadro(tipo, lista, n, x, y); x += PASSO; });
      if (modifica) aggiungi(tipo, lista, x, y, lista.length ? 'coda' : 'largo');
    };

    const yNome = y;
    y += 58;

    if (modifica || dati.archetipo.length || dati.lezioni.length) {
      orizzontale();
      if (dati.archetipo.length) riquadro('archetipo', dati.archetipo, dati.archetipo[0], 0, y);
      else if (modifica) aggiungi('archetipo', dati.archetipo, 0, y, 'largo');
      if (modifica || dati.lezioni.length) {
        verticale(PASSO, y - 6, y + A + 6);
        fila('lezione', dati.lezioni, PASSO + STACCO);
      }
      y += A + 22;
    }

    if (modifica || dati.fondamentali.length) {
      orizzontale();
      let fondo = y + A;
      // Disegna un ramo e restituisce la sua larghezza
      const ramo = (tipo, lista, nodo, x, y) => {
        riquadro(tipo, lista, nodo, x, y);
        fondo = Math.max(fondo, y + A);
        const figlio = TIPI[tipo].figlio, centro = x + L / 2, sotto = y + RIGA;
        if (!figlio) return PASSO;
        const lega = (cx, chiara) => linee.push({ x1: centro, y1: y + A, x2: cx, y2: sotto, chiara });
        let largo = 0;
        for (const f of nodo.figli) {
          lega(x + largo + L / 2, false);
          largo += ramo(figlio, nodo.figli, f, x + largo, sotto);
        }
        if (modifica) {
          const modo = largo ? 'coda' : 'sotto';
          lega(largo ? x + largo + PIU / 2 : centro, true);
          aggiungi(figlio, nodo.figli, x + largo, sotto, modo, nodo);
          fondo = Math.max(fondo, sotto + A);
          if (largo) largo += POSTO_PIU;
        }
        return Math.max(PASSO, largo);
      };
      let x = 0;
      const divisori = [];
      for (const f of dati.fondamentali) {
        if (x) divisori.push(x - STACCO);
        x += ramo('fondamentale', dati.fondamentali, f, x, y) + STACCO;
      }
      if (modifica) {
        if (x) divisori.push(x - STACCO);
        aggiungi('fondamentale', dati.fondamentali, x, y, x ? 'coda' : 'largo');
      }
      divisori.forEach(d => verticale(d, y - 6, fondo + 6));
      y = fondo + 22;
    }

    if (modifica || dati.sventure.length) {
      orizzontale();
      fila('sventura', dati.sventure, 0);
      y += A + 22;
    }

    segna(misura(titolo(dati, modifica), 28, 700));
    return { riquadri, piu, linee, separatori, yNome, larghezza: Math.ceil(destra) + MARGINE * 2, altezza: y + MARGINE - 22, destra };
  };

  // Restituisce l'SVG e, per ogni elemento cliccabile, cosa modifica
  const disegna = (dati, modifica) => {
    const d = disponi(dati, modifica), azioni = [], intestazione = titolo(dati, modifica);
    const tasto = (azione, etichetta, dentro) => {
      if (!modifica) return dentro;
      azioni.push(azione);
      return `<g class="az" data-a="${azioni.length - 1}" role="button" tabindex="0" aria-label="${esc(etichetta)}"><title>${esc(etichetta)}</title>${dentro}</g>`;
    };
    const scritta = (righe, corpo, cx, cy, colore, peso = 600) => righe.map((r, i) =>
      `<text x="${cx}" y="${cy + (i - (righe.length - 1) / 2) * corpo * 1.2 + corpo * .35}" font-size="${corpo}" font-weight="${peso}" text-anchor="middle" fill="${colore}">${esc(r)}</text>`).join('');

    let s = '';
    for (const [x1, y1, x2, y2] of d.separatori) s += `<path d="M${x1} ${y1}L${x2 ?? d.destra} ${y2}" stroke="#c2c2c2" stroke-width="2" stroke-linecap="round"/>`;
    // Prima le linee chiare, così quelle scure restano sopra
    for (const l of [...d.linee].sort((a, b) => b.chiara - a.chiara)) {
      const m = (l.y1 + l.y2) / 2;
      s += `<path d="M${l.x1} ${l.y1}V${m}H${l.x2}V${l.y2}" fill="none" stroke="${l.chiara ? '#c2c2c2' : '#777'}" stroke-width="2.5"/>`;
    }

    if (intestazione) s += tasto({ tipo: 'nome', x: 0, y: d.yNome - 6 }, dati.nome ? `Nome: ${dati.nome}. Modifica` : 'Scrivi il nome del personaggio',
      `<rect class="zona" x="-8" y="${d.yNome - 8}" width="${misura(intestazione, 28, 700) + 16}" height="46" rx="8" fill="#fff"/>
       <text x="0" y="${d.yNome + 25}" font-size="28" font-weight="700" fill="${dati.nome || !modifica ? '#222' : '#767676'}">${esc(intestazione)}</text>`);

    for (const r of d.riquadri) {
      const t = TIPI[r.tipo], { corpo, righe } = adatta(r.nodo.nome);
      s += tasto(r, `${t.nome}: ${r.nodo.nome}. Modifica`,
        `<rect x="${r.x}" y="${r.y}" width="${L}" height="${A}" rx="11" fill="${t.fondo}" stroke="${t.bordo}" stroke-width="2.5"/>` +
        scritta(righe, corpo, r.x + L / 2, r.y + A / 2, t.testo || '#222'));
    }
    for (const p of d.piu) {
      const t = TIPI[p.tipo], largo = p.modo === 'largo';
      const w = largo ? L : PIU, h = largo ? A : PIU;
      const x = p.modo === 'sotto' ? p.x + (L - PIU) / 2 : p.x, y = p.padre || largo ? p.y : p.y + (A - PIU) / 2;
      const cx = x + w / 2, cy = y + h / 2;
      s += tasto(p, `Aggiungi ${t.nome}${p.padre ? ` a ${p.padre.nome}` : ''}`,
        `<rect class="piu" x="${x}" y="${y}" width="${w}" height="${h}" rx="9" fill="#d3e8ee" stroke="#8fd0e6" stroke-width="2.5"/>` +
        (largo ? scritta([`+ ${t.nome}`], 15, cx, cy, '#17677f')
          : `<path d="M${cx - 11} ${cy}H${cx + 11}M${cx} ${cy - 11}V${cy + 11}" stroke="#3f9fbd" stroke-width="3" stroke-linecap="round"/>`));
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${d.larghezza}" height="${d.altezza}" viewBox="${-MARGINE} 0 ${d.larghezza} ${d.altezza}" font-family="${FONT}">
      <rect x="${-MARGINE}" width="${d.larghezza}" height="${d.altezza}" fill="#fff"/>${s}</svg>`;
    return { svg, azioni, larghezza: d.larghezza, altezza: d.altezza };
  };

  const CSS = `
  :host{display:block;margin:1.5rem auto;padding:.75rem 1.2rem .85rem;text-shadow:none;
    background:var(--bg-elev,#1b222d);color:var(--text,#e6e1d5);border:1px solid var(--border,#262e3a);border-radius:12px}
  *{box-sizing:border-box}
  .tit{font-weight:700;text-align:center;margin-bottom:.5rem}
  .scorri{overflow-x:auto;background:#fff;border-radius:10px}
  .foglio{position:relative;margin:0 auto}
  svg{display:block}
  .az{cursor:pointer;outline:none}
  .az:hover rect:not(.zona){filter:brightness(.95)}
  .az:hover .zona{fill:#f0f0f0}
  .az:focus-visible rect{stroke:#1f6fd6;stroke-width:4}
  .ed{position:absolute;display:flex;gap:4px;z-index:1}
  .ed input{flex:1;min-width:0;height:44px;padding:0 10px;font:600 16px ${FONT};color:#222;background:#fff;border:2px solid #1f6fd6;border-radius:10px;outline:none}
  .ed button{flex:0 0 44px;height:44px;border:0;border-radius:10px;background:#d64541;color:#fff;font-size:1.3em;line-height:1;cursor:pointer}
  button:focus-visible{outline:3px solid var(--link,#7fb6ff);outline-offset:2px}
  .tasti{display:flex;gap:.6rem;max-width:420px;margin:.7rem auto 0}
  .tasti button{flex:1;min-height:40px;border:1px solid transparent;border-radius:12px;font:inherit;font-weight:700;cursor:pointer;touch-action:manipulation}
  .scarica{background:var(--accent,#e8b84b);color:#1b1605}
  .tasti .nuova{background:none;color:inherit;border-color:var(--muted,#9aa3ad)}
  .tasti button:hover{filter:brightness(1.08)}
  .msg{text-align:center;font-size:.88rem}
  .msg:not(:empty){margin-top:.4rem}
  .nota{margin-top:.4rem;text-align:center;font-size:.78rem;color:var(--muted,#9aa3ad)}
  .nota.avviso{color:inherit;font-weight:600}`;

  class Scheda extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      // Ogni tratto è { nome, figli }. L'Archetipo è una lista con al più un elemento.
      this.dati = schedaVuota();
      const r = this.r = this.attachShadow({ mode: 'open' });
      r.innerHTML = `<style>${CSS}</style>
        <div class="tit">Crea il tuo personaggio</div>
        <div class="scorri"><div class="foglio"><div class="disegno"></div></div></div>
        <div class="tasti"><button class="nuova" type="button">Nuova scheda</button><button class="scarica" type="button">Scarica PNG</button></div>
        <div class="msg" role="status"></div>
        <div class="nota" role="status"></div>`;
      this.scorri = r.querySelector('.scorri'); this.foglio = r.querySelector('.foglio');
      this.disegno = r.querySelector('.disegno'); this.msg = r.querySelector('.msg');
      this.nota = r.querySelector('.nota');

      // Con un campo aperto, un clic nel widget non deve togliergli il focus: la conferma ridisegna
      // la scheda, e il bersaglio del clic sparirebbe prima di riceverlo.
      r.addEventListener('mousedown', e => { if (this.ed && e.target !== this.ed.campo) e.preventDefault(); });
      r.addEventListener('click', e => {
        if (e.target.closest('.ed')) return;
        const g = e.target.closest('.az'), azione = g && this.azioni[g.dataset.a];
        this.conferma();
        if (azione) this.apri(azione);
        else if (e.target.closest('.scarica')) this.scarica();
        else if (e.target.closest('.nuova')) this.nuova();
      });
      this.disegno.addEventListener('keydown', e => {
        const g = e.target.closest('.az');
        if (!g || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault();
        this.apri(this.azioni[g.dataset.a]);
      });
      this.mostra();
      new ResizeObserver(() => this.scala()).observe(this.scorri);

      // Se la pagina si chiude o va in secondo piano, il campo ancora aperto non deve andare perso
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.conferma(); });
      // Le altre finestre aperte sul manuale avvisano quando salvano: senza, una scheda vecchia sovrascriverebbe la nuova
      if (window.BroadcastChannel) {
        this.canale = new BroadcastChannel('nb-scheda');
        this.canale.onmessage = () => this.carica();
      }
      // Bloccata finché non si sa cosa c'è nell'archivio
      this.inert = true;
      this.carica().finally(() => { this.inert = false; });
    }

    annota(stato) {
      this.nota.textContent = NOTE[stato];
      this.nota.classList.toggle('avviso', stato !== 'ok');
    }
    // Legge la scheda dall'archivio; this.ultimo è l'ultimo JSON letto o scritto
    async carica() {
      const prima = this.ultimo;
      let stato = 'ok';
      try {
        const json = await archivio.leggi('corrente');
        // Se nel frattempo la scheda è stata modificata qui, vale la modifica
        if (json !== undefined && json !== prima && this.ultimo === prima) {
          let dati;
          try { dati = daJson(json); } catch (err) {
            console.error(err);
            await archivio.scrivi('illeggibile', json);
            dati = schedaVuota();
            stato = 'illeggibile';
          }
          this.chiudi();
          this.dati = dati;
          this.ultimo = json;
          this.mostra();
        }
        this.attivo = true;
      } catch (err) {
        console.error(err);
        stato = 'guasto';
      }
      this.annota(stato);
    }
    // Va chiamata dopo ogni modifica a this.dati. Se la prima lettura è fallita non scrive: potrebbe cancellare una scheda esistente
    async registra() {
      const json = inJson(this.dati);
      if (!this.attivo || json === this.ultimo) return;
      this.ultimo = json;
      try {
        await archivio.scrivi('corrente', json);
        this.canale?.postMessage('salvata');
        this.annota('ok');
      } catch (err) {
        console.error(err);
        if (this.ultimo === json) this.ultimo = null; // la prossima conferma riprova
        this.annota('guasto');
      }
    }

    mostra() {
      Object.assign(this, disegna(this.dati, true));
      this.disegno.innerHTML = this.svg;
      this.scala();
    }
    // Rimpicciolisce la scheda per farla entrare; sotto SCALA_MIN scorre in orizzontale
    scala() {
      const k = Math.min(1, Math.max(SCALA_MIN, this.scorri.clientWidth / this.larghezza));
      const svg = this.disegno.firstElementChild;
      svg.setAttribute('width', this.larghezza * k); svg.setAttribute('height', this.altezza * k);
      this.foglio.style.width = this.larghezza * k + 'px';
      if (this.ed) {
        const { box, azione } = this.ed;
        box.style.left = (azione.x + MARGINE) * k + 'px';
        box.style.top = azione.y * k + 'px';
      }
    }

    apri(azione) {
      const { tipo, nodo } = azione, t = TIPI[tipo];
      const box = document.createElement('div'), campo = document.createElement('input');
      box.className = 'ed'; box.style.width = tipo === 'nome' ? '300px' : nodo ? '240px' : '200px';
      campo.type = 'text'; campo.maxLength = 60; campo.autocomplete = 'off';
      campo.value = tipo === 'nome' ? this.dati.nome : nodo ? nodo.nome : '';
      campo.placeholder = t.nuovo + '…'; campo.setAttribute('aria-label', nodo ? t.nome : t.nuovo);
      box.append(campo);
      if (nodo) {
        const via = document.createElement('button');
        via.type = 'button'; via.textContent = '×'; via.title = 'Rimuovi'; via.setAttribute('aria-label', `Rimuovi ${nodo.nome}`);
        via.addEventListener('click', () => this.rimuovi(azione));
        box.append(via);
      }
      box.addEventListener('keydown', e => {
        if (e.isComposing) return;
        const ultimo = e.target === box.lastElementChild;
        if (e.key === 'Escape') { e.preventDefault(); this.chiudi(); this.fuoco(azione); }
        else if ((e.key === 'Enter' && e.target === campo) || (e.key === 'Tab' && (e.shiftKey ? e.target === campo : ultimo))) {
          e.preventDefault();
          this.fuoco(this.conferma());
        }
      });
      box.addEventListener('focusout', e => { if (this.ed?.box === box && !box.contains(e.relatedTarget)) this.conferma(); });
      this.ed = { box, campo, azione };
      this.msg.textContent = '';
      this.foglio.append(box);
      this.scala();
      campo.focus(); campo.select();
    }
    // Azzera this.ed prima di togliere il campo: la rimozione scatena focusout
    chiudi() { const ed = this.ed; this.ed = null; ed?.box.remove(); return ed; }

    // Applica il campo aperto; restituisce cosa rimettere a fuoco
    conferma() {
      const ed = this.chiudi();
      if (!ed) return null;
      const { azione } = ed, testo = pulisci(ed.campo.value);
      let { nodo } = azione;
      if (azione.tipo === 'nome') this.dati.nome = testo;
      else if (testo && nodo) nodo.nome = testo;
      else if (testo) azione.lista.push(nodo = { nome: testo, figli: [] });
      this.mostra();
      this.registra();
      return { ...azione, nodo };
    }
    rimuovi(azione) {
      this.conferma();
      const { lista, nodo } = azione;
      if (nodo.figli.length && !confirm(`Rimuovere "${nodo.nome}" e tutti i tratti collegati?`)) return this.fuoco(azione);
      lista.splice(lista.indexOf(nodo), 1);
      this.mostra();
      this.registra();
      this.fuoco({ lista });
    }
    vuota() {
      const { nome, ...liste } = this.dati;
      return !nome && !Object.values(liste).some(l => l.length);
    }
    nuova() {
      this.msg.textContent = '';
      if (this.vuota() || !confirm('Cancellare la scheda attuale e ricominciare da zero? Non si può annullare.')) return;
      this.dati = schedaVuota();
      this.mostra();
      this.registra();
    }
    fuoco({ tipo, lista, nodo }) {
      const i = this.azioni.findIndex(a => tipo === 'nome' ? a.tipo === 'nome' : a.lista === lista && a.nodo === nodo);
      this.disegno.querySelector(`[data-a="${i}"]`)?.focus({ preventScroll: true });
    }

    async scarica() {
      const { nome } = this.dati;
      if (this.vuota()) {
        this.msg.textContent = 'La scheda è ancora vuota: aggiungi almeno un nome o un tratto.';
        return;
      }
      try {
        const { svg, larghezza, altezza } = disegna(this.dati, false);
        const img = new Image();
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.toWellFormed?.() ?? svg);
        await img.decode();
        // Doppia risoluzione, entro i limiti dei canvas sui telefoni
        const k = Math.min(2, 8000 / larghezza, Math.sqrt(16e6 / (larghezza * altezza)));
        const tela = document.createElement('canvas');
        tela.width = Math.round(larghezza * k); tela.height = Math.round(altezza * k);
        tela.getContext('2d').drawImage(img, 0, 0, tela.width, tela.height);
        const blob = await new Promise(f => tela.toBlob(f, 'image/png'));
        if (!blob) throw new Error('PNG non creato');
        const a = document.createElement('a'), url = URL.createObjectURL(blob);
        a.href = url;
        a.download = (nome.replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '') || 'scheda-personaggio') + '.png';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        this.msg.textContent = `Download avviato: ${a.download}`;
      } catch (err) {
        console.error(err);
        this.msg.textContent = 'Non sono riuscito a creare il PNG. Riprova, o fai uno screenshot della scheda.';
      }
    }
  }
  customElements.define('nb-scheda', Scheda);
})();
