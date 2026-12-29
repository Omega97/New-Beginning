/* Simulatore del sacchetto: definisce il tag <nb-sacchetto>.
   build-manual.mjs lo inserisce in index.html; il tag va scritto nel markdown dove serve.
   Attributi facoltativi: bianchi, neri, estrai, difficolta, soglia (se assente: infinita). */
(() => {
  const MAX = 20, NS = 'http://www.w3.org/2000/svg';

  // Numero casuale equo tra 0 e n-1
  const caso = n => {
    const b = new Uint32Array(1), lim = Math.floor(2 ** 32 / n) * n;
    do crypto.getRandomValues(b); while (b[0] >= lim);
    return b[0] % n;
  };
  const mescola = a => {
    for (let i = a.length - 1; i > 0; i--) { const j = caso(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const conta = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;

  // Regole di P1, "Successo e Fallimento"
  const esito = (w, b, { neri, difficolta }) => {
    if (w >= difficolta && b < neri) return b === 0
      ? ['st', 'Successo Totale ⭐', 'Hai estratto solo ⚪.']
      : ['sp', 'Successo Parziale ✅', `Riesci, ma hai ${b} ⚫ da spendere.`];
    if (w === 0) return ['ft', 'Fallimento Totale ❌', 'Hai estratto solo ⚫.'];
    return ['fp', 'Fallimento Parziale 🔻', w >= difficolta
      ? 'I ⚪ bastavano, ma hai pescato tutti i ⚫ del sacchetto.'
      : `I ⚪ non bastano: ne servivano ${difficolta}.`];
  };
  // Regole di P1, "Soglia Critica": l'Uscita di Scena si aggiunge all'esito, non lo sostituisce
  const conSoglia = ([cl, titolo, testo], b, soglia) => b > soglia
    ? [cl + ' us', titolo + ' e Uscita di Scena 💀', `${testo} Superi la Soglia Critica (${soglia}): esci di scena.`]
    : [cl, titolo, testo];

  const CSS = `
  :host{display:block;max-width:660px;margin:1.5rem auto;padding:.75rem 1.2rem .85rem;text-shadow:none;
    background:var(--bg-elev,#1b222d);color:var(--text,#e6e1d5);border:1px solid var(--border,#262e3a);border-radius:12px}
  *{box-sizing:border-box}
  .tit{font-weight:700;text-align:center}
  .campo{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.4rem 2rem;margin-top:.1rem}
  svg{display:block;flex:0 1 250px;min-width:0;height:auto}
  .tk{stroke:#8d8d8d;stroke-width:2}
  .w{fill:#fff}.b{fill:#1d1d1f}
  .righe{flex:1 1 270px;display:grid;gap:.25rem}
  .riga{display:flex;align-items:center;justify-content:space-between;gap:.5rem}
  .riga:nth-child(-n+3)>span:first-child{font-weight:700}
  .cmd{display:flex;align-items:center;gap:.3rem}
  .cmd output{min-width:2.2ch;text-align:center;font-weight:700;font-variant-numeric:tabular-nums}
  button{font:inherit;color:inherit;cursor:pointer;touch-action:manipulation}
  button:focus-visible{outline:3px solid var(--link,#7fb6ff);outline-offset:2px}
  .pm{width:42px;height:36px;padding:0;border:1px solid #8888;border-radius:10px;background:none;font-size:1.3em;line-height:1}
  .pm:hover{border-color:var(--accent,#e8b84b)}
  [aria-disabled=true]{opacity:.35;cursor:default}
  .vai,.ris{width:100%;max-width:420px;margin:.6rem auto 0}
  .vai{display:block;min-height:40px;border:0;border-radius:12px;background:var(--accent,#e8b84b);color:#1b1605;font-weight:700}
  .vai:hover{filter:brightness(1.08)}
  .ris{min-height:5.4em;padding:.25rem 1rem;border-radius:12px;border:2px solid #8884;text-align:center;line-height:1.45;display:flex;flex-direction:column;justify-content:center}
  .ris b{font-size:1.15em}
  .st{border-color:#3c9a4b;background:#3c9a4b22}.sp{border-color:#93a81e;background:#93a81e22}
  .fp{border-color:#e08a2b;background:#e08a2b22}.ft{border-color:#d64541;background:#d6454122}
  .us{border-color:#a566d6}`;

  class Sacchetto extends HTMLElement {
    connectedCallback() {
      if (this.shadowRoot) return;
      const v = (n, min, d) => {
        const x = parseInt(this.getAttribute(n), 10);
        return Number.isNaN(x) ? d : Math.min(MAX, Math.max(min, x));
      };
      this.s = {
        bianchi: v('bianchi', 1, 1), neri: v('neri', 1, 1), estrai: v('estrai', 1, 1),
        difficolta: v('difficolta', 1, 1), soglia: v('soglia', 0, Infinity),
      };
      this.limita();
      const riga = (k, t) => `<div class="riga"><span>${t}</span><span class="cmd" data-k="${k}">
        <button class="pm" type="button" data-d="-1" aria-label="${t}: diminuisci">−</button><output aria-label="${t}"></output>
        <button class="pm" type="button" data-d="1" aria-label="${t}: aumenta">+</button></span></div>`;
      const r = this.r = this.attachShadow({ mode: 'open' });
      r.innerHTML = `<style>${CSS}</style>
        <div class="tit">Prova il sacchetto</div>
        <div class="campo"><svg viewBox="64 0 292 253" role="img" aria-label="Il sacchetto e i token estratti">
          <g class="sacco" fill="#f3e6d3" stroke="#8a6239" stroke-width="3" stroke-linejoin="round">
            <path d="M158 114C60 152 60 240 122 245H298C360 240 360 152 262 114Z"/>
            <path d="M158 114L142 91Q176 102 210 93Q244 102 278 91L262 114Z"/>
            <path d="M154 114H266" stroke-width="7" stroke-linecap="round"/>
          </g><g class="token"></g></svg>
        <div class="righe">${riga('bianchi', '⚪ nel sacchetto')}${riga('neri', '⚫ nel sacchetto')}
          ${riga('estrai', 'Token da estrarre')}${riga('difficolta', 'Difficoltà')}${riga('soglia', 'Soglia Critica')}</div></div>
        <button class="vai" type="button">Estrai</button>
        <div class="ris" role="status"></div>`;
      this.g = r.querySelector('.token'); this.vai = r.querySelector('.vai'); this.ris = r.querySelector('.ris');
      r.addEventListener('click', e => {
        const p = e.target.closest('.pm');
        if (p) this.cambia(p.parentNode.dataset.k, +p.dataset.d);
        else if (e.target.closest('.vai')) this.estrai();
      });
      this.disegna();
    }

    // Valore dopo un clic su +/-. La Soglia vale 0, 1, ..., neri, infinito.
    prossimo(k, d) {
      const s = this.s;
      if (k === 'soglia') {
        if (s.soglia === Infinity) return d < 0 ? s.neri : Infinity;
        return s.soglia + d > s.neri ? Infinity : Math.max(0, s.soglia + d);
      }
      return Math.min(k === 'estrai' ? s.bianchi + s.neri : MAX, Math.max(1, s[k] + d));
    }
    // Estrazione e Soglia dipendono da quanti token ci sono nel sacchetto
    limita() {
      const s = this.s;
      s.estrai = Math.min(s.estrai, s.bianchi + s.neri);
      if (s.soglia !== Infinity) s.soglia = Math.min(s.soglia, s.neri);
    }
    cambia(k, d) {
      const n = this.prossimo(k, d);
      if (this.occupato || n === this.s[k]) return;
      this.s[k] = n;
      this.limita();
      this.disegna();
    }

    // aria-disabled e non disabled: cosi' chi usa la tastiera non perde il focus
    aggiornaTasti() {
      this.r.querySelectorAll('.cmd').forEach(c => {
        const k = c.dataset.k, x = this.s[k];
        c.querySelector('output').textContent = x === Infinity ? '∞' : x;
        c.querySelectorAll('.pm').forEach(p =>
          p.setAttribute('aria-disabled', !!this.occupato || this.prossimo(k, +p.dataset.d) === x));
      });
      this.vai.setAttribute('aria-disabled', !!this.occupato);
    }

    // Posizioni in griglia, centrate su (210, y); con tanti token la griglia si stringe
    posti(n, perRiga, passo, y) {
      const righe = Math.ceil(n / perRiga), out = [];
      for (let i = 0; i < n; i++) {
        const q = Math.floor(i / perRiga), inRiga = Math.min(perRiga, n - q * perRiga);
        out.push([210 + (i % perRiga - (inRiga - 1) / 2) * passo, y + (q - (righe - 1) / 2) * passo]);
      }
      return out;
    }
    get fitto() { return this.s.bianchi + this.s.neri > 24; }
    nelSacco(n) { return this.fitto ? this.posti(n, 10, 21, 187) : this.posti(n, 8, 26, 187); }
    inMano(n) { return this.fitto ? this.posti(n, 12, 22, 44) : this.posti(n, 8, 28, 44); }

    disegna() {
      const { bianchi, neri } = this.s, col = [...Array(bianchi).fill('w'), ...Array(neri).fill('b')];
      const p = this.nelSacco(col.length), raggio = this.fitto ? 8 : 10;
      this.g.replaceChildren(...col.map((c, i) => {
        const e = document.createElementNS(NS, 'circle');
        e.setAttribute('r', raggio); e.setAttribute('class', 'tk ' + c); e.c = c; this.metti(e, p[i]);
        return e;
      }));
      this.ris.className = 'ris'; this.ris.textContent = 'Quanti token osi estrarre?';
      this.aggiornaTasti();
    }
    metti(e, [x, y]) { e.style.transform = `translate(${x}px,${y}px)`; e.style.opacity = 1; }

    async estrai() {
      if (this.occupato) return;
      this.occupato = true;
      this.disegna(); this.ris.textContent = 'Mescoli il sacchetto…';
      const n = this.s.estrai, tutti = mescola([...this.g.children]);
      const presi = tutti.slice(0, n), resto = tutti.slice(n).sort((x, y) => (x.c < y.c) - (x.c > y.c));
      const mano = this.inMano(n), dentro = this.nelSacco(resto.length);
      const fermo = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const pausa = ms => new Promise(f => setTimeout(f, ms));

      if (!fermo) {
        tutti.forEach(e => { e.animate([{ opacity: 1 }, { opacity: 0 }], 140); e.style.opacity = 0; });
        const sacco = this.r.querySelector('.sacco'); sacco.style.transformOrigin = '210px 245px';
        sacco.animate([0, -5, 5, -4, 4, -2, 0].map(a => ({ transform: `rotate(${a}deg)` })), { duration: 480, easing: 'ease-in-out' });
        await pausa(500);
      }
      const passo = Math.min(130, 900 / n);
      presi.forEach((e, i) => {
        this.metti(e, mano[i]);
        if (!fermo) e.animate([
          { transform: 'translate(210px,102px) scale(.6)', opacity: 0 },
          { transform: 'translate(210px,80px) scale(1)', opacity: 1, offset: .35 },
          { transform: `translate(${mano[i][0]}px,${mano[i][1]}px) scale(1)`, opacity: 1 }
        ], { duration: 420, delay: i * passo, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' });
      });
      if (!fermo) await pausa(420 + (n - 1) * passo);
      resto.forEach((e, i) => { this.metti(e, dentro[i]); if (!fermo) e.animate([{ opacity: 0 }, { opacity: 1 }], 200); });

      const w = presi.filter(e => e.c === 'w').length, b = n - w;
      const [cl, titolo, testo] = conSoglia(esito(w, b, this.s), b, this.s.soglia);
      this.ris.className = 'ris ' + cl;
      const t = document.createElement('b'); t.textContent = titolo;
      const d = document.createElement('span'); d.textContent = `${conta(w, 'bianco', 'bianchi')}, ${conta(b, 'nero', 'neri')}. ${testo}`;
      this.ris.replaceChildren(t, d);
      this.occupato = false; this.aggiornaTasti();
    }
  }
  customElements.define('nb-sacchetto', Sacchetto);
})();
