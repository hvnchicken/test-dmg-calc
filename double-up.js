/* VGC Double-Up Calculator add-on */
(() => {
  'use strict';
  if (window !== window.top || document.getElementById('du-root')) return;

  const $ = id => document.getElementById(id);

  function ready(w) {
    return !!(w.jQuery && w.Pokemon && w.Field &&
      w.calculateAllMoves && w.pokedex && w.moves &&
      w.damageResults &&
      w.document.querySelector('#p1 .set-selector')?.value);
  }

  function waitFor(test, timeout = 20000) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      function tick() {
        try {
          if (test()) return resolve();
        } catch {}
        if (Date.now() - start > timeout)
          return reject(new Error('Calculator initialization timed out.'));
        setTimeout(tick, 150);
      }
      tick();
    });
  }

  function el(tag, attrs = {}, text = '') {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) =>
      node.setAttribute(k, v));
    node.textContent = text;
    return node;
  }

  function percent(n, hp) {
    return (100 * n / hp).toFixed(1) + '%';
  }

  function range(a, hp) {
    return `${a[0]}-${a[1]} HP (${percent(a[0], hp)} - ${percent(a[1], hp)})`;
  }

  function getRolls(result, move, attacker) {
    if (move.isOHKO ||
        ['Pain Split', 'Endeavor'].includes(move.name) ||
        (move.hits != null && move.hits !== 1) ||
        attacker.ability === 'Parental Bond')
      throw new Error('Unsupported move');

    const rolls = Array.isArray(result.damage)
      ? result.damage : [result.damage];

    if (!rolls.length ||
        rolls.some(x => !Number.isInteger(x) || x < 0))
      throw new Error('Unsupported damage distribution');

    return rolls;
  }

  function combine(a, b, hp) {
    let min = Infinity, max = 0, ko = 0, total = 0;
    for (const x of a) {
      for (const y of b) {
        const damage = x + y;
        min = Math.min(min, damage);
        max = Math.max(max, damage);
        total++;
        if (damage >= hp) ko++;
      }
    }
    return { min, max, ko, total };
  }

  async function start() {
    await waitFor(() => ready(window));

    if (window.gen !== 10) {
      window.jQuery('#gen10').prop('checked', true)
        .trigger('change');
      await waitFor(() => window.gen === 10 && ready(window));
    }

    const p1 = $('p1');
    const p2 = $('p2');
    const field = $('field-panel');

    if (!p1 || !p2 || !field)
      throw new Error('Original layout not found.');

    window.jQuery('#doubles').prop('checked', true)
      .trigger('change');

    const style = el('style');
    style.textContent = `
      #du-root {
        margin: 8px 0 12px;
        font: inherit;
        color: inherit;
      }
      #du-layout {
        display: grid;
        grid-template-columns:
          minmax(320px,1fr)
          minmax(320px,1fr)
          minmax(250px,.78fr)
          minmax(320px,1fr);
        gap: 8px;
        align-items: start;
        clear: both;
      }
      #du-layout > .panel {
        width: 100% !important;
        float: none !important;
        margin: 0 !important;
        box-sizing: border-box;
        min-width: 0 !important;
        max-width: none !important;
      }
      #du-layout iframe {
        border: 0;
        width: 100%;
        min-height: 450px;
        display: block;
      }
      body > .wrapper {
        max-width: 1750px !important;
        width: 96% !important;
        min-width: 0 !important;
      }
      #du-moves {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        max-width: 780px;
      }
      #du-moves label {
        display: flex;
        align-items: center;
        gap: 8px;
        margin: 0;
      }
      #du-root button {
        font: inherit;
        cursor: pointer;
        color: #eee;
        background: #303238;
        border: 1px solid #838588;
        border-radius: 3px;
        padding: 3px 6px;
      }
      #du-moves button {
        width: 130px;
      }
      #du-root button.active {
        background: #666;
        font-weight: bold;
      }
      #du-summary {
        font-weight: bold;
        margin: 10px 0;
        white-space: pre-line;
      }
      #du-matrix {
        border-collapse: collapse;
        max-width: 780px;
        width: 100%;
        margin: 8px 0;
      }
      #du-matrix td, #du-matrix th {
        border: 1px solid #777;
        padding: 4px;
        text-align: center;
      }
      #du-matrix button {
        width: 100%;
      }
      #du-root details {
        margin: 6px 0;
      }
      #du-root summary {
        cursor: pointer;
      }
      #du-root .note {
        font-size: .9em;
        opacity: .8;
      }
      @media(max-width:1300px) {
        #du-layout {
          grid-template-columns:
            minmax(300px,1fr)
            minmax(240px,.8fr)
            minmax(300px,1fr);
        }
        #du-layout > #p1 {
          grid-column:1; grid-row:1;
        }
        #du-layout iframe {
          grid-column:1; grid-row:2;
        }
        #du-layout > #field-panel {
          grid-column:2; grid-row:1/span 2;
        }
        #du-layout > #p2 {
          grid-column:3; grid-row:1/span 2;
        }
      }
      @media(max-width:950px) {
        #du-layout {
          grid-template-columns:repeat(2,minmax(0,1fr));
        }
        #du-layout > #p1 {
          grid-column:1; grid-row:1;
        }
        #du-layout iframe {
          grid-column:2; grid-row:1;
        }
        #du-layout > #field-panel {
          grid-column:1; grid-row:2;
        }
        #du-layout > #p2 {
          grid-column:2; grid-row:2;
        }
      }
    `;
    document.head.append(style);

    const root = el('section', { id: 'du-root' });
    root.innerHTML = `
      <h3>Champions — Double-up Damage</h3>
      <div id="du-moves"></div>
      <div id="du-summary">Loading second attacker...</div>
      <details>
        <summary>All 16 move combinations — KO probability</summary>
        <table id="du-matrix"></table>
      </details>
      <div>
        <label><input id="du-help-a" type="checkbox">
          Helping Hand A</label>
        <label><input id="du-help-b" type="checkbox">
          Helping Hand B</label>
        <label><input id="du-single-a" type="checkbox">
          Single Target A</label>
        <label><input id="du-single-b" type="checkbox">
          Single Target B</label>
      </div>
      <div style="margin:8px 0">
        <input id="du-paste-url"
          placeholder="https://pokepast.es/..."
          style="width:260px">
        <button id="du-paste-load">Import PokéPaste</button>
        <button id="du-refresh">Refresh B's saved teams</button>
        <span id="du-paste-status"></span>
      </div>
      <p class="note">
        Combined odds assume both moves hit and no changes
        to HP-dependent abilities, items or defensive stats
        between attacks. Shared battlefield settings apply
        to both attackers.
      </p>
    `;

    const layout = el('div', { id: 'du-layout' });

    function childURL() {
      const url = new URL('index.html', location.href);
      url.searchParams.set('duFrame', Date.now());
      return url.href;
    }

    const frame = el('iframe', {
      title: 'Attacker B',
      src: childURL()
    });

    p1.before(root, layout);
    layout.append(p1, frame, field, p2);

    if (p1.querySelector('.panel-title'))
      p1.querySelector('.panel-title').textContent =
        'Attacker A';

    if (p2.querySelector('.panel-title'))
      p2.querySelector('.panel-title').textContent =
        'Target';

    let w = frame.contentWindow;
    let selected = [0, 0];
    let timer;
    let busy = false;

    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(update, 160);
    }

    async function connect() {
      try {
        await waitFor(() => ready(frame.contentWindow));
        w = frame.contentWindow;
        const d = w.document;

        if (d.getElementById('du-child-css')) return;

        if (w.gen !== 10)
          w.jQuery('#gen10').prop('checked', true)
            .trigger('change');

        const css = d.createElement('style');
        css.id = 'du-child-css';
        css.textContent = `
          body {
            margin:0 !important;
            min-width:0 !important;
            overflow-x:hidden;
          }
          body > .wrapper {
            width:100% !important;
            min-width:0 !important;
            max-width:none !important;
            margin:0 !important;
            padding:0 !important;
          }
          body > .header,
          body > .wrapper > *:not(#p1) {
            display:none !important;
          }
          #p1 {
            display:block !important;
            float:none !important;
            width:100% !important;
            max-width:none !important;
            margin:0 !important;
            box-sizing:border-box;
          }
        `;
        d.head.append(css);

        const title = d.querySelector('#p1 .panel-title');
        if (title) title.textContent = 'Attacker B';

        function resize() {
          let h = d.querySelector('#p1')
            .getBoundingClientRect().bottom;
          const drop = d.querySelector('.select2-drop-active');
          if (drop) h = Math.max(
            h, drop.getBoundingClientRect().bottom);
          frame.style.height = Math.ceil(h + 12) + 'px';
        }

        resize();

        new w.ResizeObserver(resize)
          .observe(d.querySelector('#p1'));

        ['change', 'input', 'click', 'keyup'].forEach(event =>
          d.addEventListener(event, () => {
            schedule();
            setTimeout(resize, 50);
          }, true));

        w.jQuery(d).on('change keyup', schedule);
        schedule();

      } catch (e) {
        $('du-summary').textContent = e.message;
      }
    }

    frame.addEventListener('load', connect);
    if (ready(w)) connect();

    function getPokemon() {
      return [
        new window.Pokemon(window.jQuery('#p1')),
        new w.Pokemon(w.jQuery('#p1')),
        new window.Pokemon(window.jQuery('#p2'))
      ];
    }

    function calculate(which) {
      const [a, b, defender] = getPokemon();
      const attacker = which === 'a' ? a : b;
      const ally = which === 'a' ? b : a;
      const f = new window.Field();

      const oldGetSide = f.getSide;

      f.getSide = function(i) {
        const side = oldGetSide.call(f, i);

        if (i === 1) {
          side.isHelpingHand = !!(
            side.isHelpingHand ||
            $('du-help-' + which).checked);

          side.isSingleTarget = !!(
            side.isSingleTarget ||
            $('du-single-' + which).checked);
        }
        return side;
      };

      if (typeof window.checkIntimidate === 'function' &&
          typeof f.getNeutralGas === 'function' &&
          !f.getNeutralGas() &&
          ally.ability === 'Intimidate' &&
          ally.abilityOn) {
        window.checkIntimidate(ally, defender);
      }

      const result =
        window.calculateAllMoves(attacker, defender, f)[0];

      return { attacker, defender, result };
    }

    function update() {
      if (busy || !ready(w)) return;

      if (window.gen !== 10 || w.gen !== 10) {
        $('du-summary').textContent =
          'Select Champions to use Double-up.';
        return;
      }

      busy = true;

      try {
        const groups = [
          calculate('a'),
          calculate('b')
        ];

        const hp = groups[0].defender.curHP;
        const maxHP = groups[0].defender.maxHP;

        if (!Number.isFinite(hp) || hp <= 0)
          throw new Error('Set valid target HP.');

        const wrap = $('du-moves');
        wrap.replaceChildren();

        const rolls = groups.map((group, i) => {
          const box = el('div');

          box.append(el('strong', {},
            `${i === 0 ? 'A' : 'B'}: ${group.attacker.name}`));

          const result = group.attacker.moves.map((move, j) => {
            const row = el('label');
            const button = el('button', {
              type: 'button'
            }, move.name);

            if (selected[i] === j)
              button.className = 'active';

            button.onclick = () => {
              selected[i] = j;
              update();
            };

            row.append(button);

            let values = null;

            try {
              values = getRolls(
                group.result[j], move, group.attacker);

              row.append(el('span', {},
                range([
                  Math.min(...values),
                  Math.max(...values)
                ], maxHP)));

            } catch {
              row.append(el('span', {}, 'Unsupported'));
            }

            box.append(row);
            return values;
          });

          wrap.append(box);
          return result;
        });

        const table = $('du-matrix');
        table.replaceChildren();

        const header = el('tr');
        header.append(el('th', {}, 'A / B'));

        groups[1].attacker.moves.forEach(move =>
          header.append(el('th', {}, move.name)));

        table.append(header);

        let chosen = null;

        for (let i = 0; i < 4; i++) {
          const row = el('tr');

          row.append(el('th', {},
            groups[0].attacker.moves[i].name));

          for (let j = 0; j < 4; j++) {
            const cell = el('td');

            if (rolls[0][i] && rolls[1][j]) {
              const result = combine(
                rolls[0][i], rolls[1][j], hp);

              const button = el('button', {
                type: 'button'
              }, (100 * result.ko / result.total)
                .toFixed(1) + '%');

              button.title = range(
                [result.min, result.max], maxHP);

              button.onclick = () => {
                selected = [i, j];
                update();
              };

              if (selected[0] === i &&
                  selected[1] === j) {
                button.className = 'active';
                chosen = result;
              }

              cell.append(button);
            } else {
              cell.textContent = '—';
            }

            row.append(cell);
          }

          table.append(row);
        }

        const name =
          groups[0].attacker.name + ' ' +
          groups[0].attacker.moves[selected[0]].name +
          ' + ' +
          groups[1].attacker.name + ' ' +
          groups[1].attacker.moves[selected[1]].name +
          ' vs. ' + groups[0].defender.name;

        $('du-summary').textContent = chosen
          ? name + '\n' +
            range([chosen.min, chosen.max], maxHP) +
            ' — ' +
            (100 * chosen.ko / chosen.total).toFixed(2) +
            '% chance to KO\n' +
            `${chosen.ko}/${chosen.total} combinations` +
            ` | Target HP: ${hp}/${maxHP}\n` +
            `Remaining HP: ${
              Math.max(0, hp - chosen.max)
            }-${Math.max(0, hp - chosen.min)}`
          : name + '\nUnsupported move combination.';

      } catch (e) {
        $('du-summary').textContent =
          'Double-up unavailable: ' + e.message;

      } finally {
        busy = false;
      }
    }

    ['input', 'change', 'click', 'keyup'].forEach(event =>
      document.addEventListener(event, e => {
        if (!root.contains(e.target) ||
            e.target.matches('input[type=checkbox]'))
          schedule();
      }, true));

    window.jQuery(document).on('change keyup', e => {
      if (!root.contains(e.target)) schedule();
    });

    $('du-refresh').onclick = () => {
      frame.src = childURL();
      $('du-summary').textContent =
        'Reloading second attacker...';
    };

    $('du-paste-load').onclick = async () => {
      const status = $('du-paste-status');

      const match = $('du-paste-url').value.trim().match(
        /^https?:\/\/pokepast\.es\/([a-f0-9]{16})(?:\/raw)?\/?$/i
      );

      if (!match) {
        status.textContent = 'Enter a valid PokéPaste URL.';
        return;
      }

      const raw = 'https://pokepast.es/' + match[1] + '/raw';
      status.textContent = 'Loading...';

      try {
        const response = await fetch(raw, {
          credentials: 'omit'
        });

        if (!response.ok)
          throw new Error('Paste unavailable');

        const text = await response.text();

        if (!text.trim() || /^\s*</.test(text))
          throw new Error('Invalid response');

        $('customMon').value = text;
        $('customMon').scrollIntoView({
          behavior: 'smooth'
        });

        status.textContent =
          'Loaded. Use the original import buttons.';

      } catch {
        status.replaceChildren(
          document.createTextNode('Direct import blocked. '),
          el('a', {
            href: raw,
            target: '_blank',
            rel: 'noopener noreferrer'
          }, 'Open raw PokéPaste'),
          document.createTextNode(
            ' and copy into the original import box.')
        );
      }
    };
  }

  start().catch(e => {
    console.warn('Double-up add-on:', e);

    const message = el('p', {},
      'Double-up could not start: ' + e.message);

    (document.querySelector('.wrapper') ||
      document.body).prepend(message);
  });
})();
/* Double-Up V5 - Layout improvements */
(() => {
    if (window !== window.top) return;

    function applyLayout() {
        const root = document.getElementById('du-root');
        const layout = document.getElementById('du-layout');

        if (!root || !layout) return false;
        if (document.getElementById('du-v5-style')) return true;

        const css = document.createElement('style');
        css.id = 'du-v5-style';
        css.textContent = `
            #du-layout {
                gap: 7px !important;
                align-items: start !important;
            }

            #du-layout iframe {
                border: none !important;
                overflow: hidden !important;
                min-height: 0 !important;
                display: block;
                width: 100% !important;
            }

            #du-root {
                margin: 8px 0 !important;
            }

            #du-root h3 {
                display: none;
            }

            #du-moves {
                gap: 7px !important;
                max-width: none !important;
                width: 53%;
                margin-bottom: 12px;
            }

            #du-moves button {
                width: 130px;
                min-height: 24px;
                border-radius: 2px;
            }

            #du-summary {
                font-size: 13px;
                line-height: 1.5;
                margin: 8px 0;
            }

            #du-root details {
                margin: 5px 0;
            }

            #du-root .note {
                font-size: 10px;
                opacity: .7;
            }

            .du-original-result[hidden] {
                display: none !important;
            }

            @media (max-width: 1300px) {
                #du-moves {
                    width: 100%;
                }
            }
        `;
        document.head.appendChild(css);

        // Hide duplicated original damage results.
        const original = [
            ...document.querySelectorAll(
                '.move-result-group, .main-result-group'
            )
        ];

        original.forEach(node => {
            node.classList.add('du-original-result');
            node.hidden = true;
        });

        // Keep original calculations accessible.
        const toggle = document.createElement('button');
        toggle.textContent = 'Show original calculator results';

        toggle.onclick = () => {
            const show = original.some(node => node.hidden);
            original.forEach(node => node.hidden = !show);

            toggle.textContent = show
                ? 'Hide original calculator results'
                : 'Show original calculator results';
        };

        // Move extra controls into a collapsible section.
        const advanced = document.createElement('details');
        const summary = document.createElement('summary');

        summary.textContent = 'Advanced settings / Import';
        advanced.appendChild(summary);

        const help = document.getElementById('du-help-a');
        const paste = document.getElementById('du-paste-url');

        if (help) advanced.appendChild(help.closest('div'));
        if (paste) advanced.appendChild(paste.closest('div'));

        advanced.appendChild(toggle);

        const note = root.querySelector('.note');
        root.insertBefore(advanced, note || null);

        // Remove the scrollbar from Attacker B.
        const frame = layout.querySelector('iframe');

        function fixFrame() {
            if (!frame) return;

            try {
                const doc = frame.contentDocument;
                const panel = doc.querySelector('#p1');

                if (!panel) return;

                if (!doc.getElementById('du-v5-frame')) {
                    const style = doc.createElement('style');
                    style.id = 'du-v5-frame';

                    style.textContent = `
                        html, body {
                            overflow: hidden !important;
                            margin: 0 !important;
                            padding: 0 !important;
                            min-width: 0 !important;
                        }

                        body > .wrapper {
                            width: 100% !important;
                            max-width: none !important;
                            min-width: 0 !important;
                            padding: 0 !important;
                            margin: 0 !important;
                        }

                        #p1 {
                            width: 100% !important;
                            box-sizing: border-box !important;
                        }

                        #p1-team-name {
                            width: 86px !important;
                        }
                    `;

                    doc.head.appendChild(style);

                    let timer;

                    const resize = () => {
                        clearTimeout(timer);
                        timer = setTimeout(() => {
                            let height =
                                panel.getBoundingClientRect().bottom;

                            const dropdown = doc.querySelector(
                                '.select2-drop-active'
                            );

                            if (dropdown) {
                                height = Math.max(
                                    height,
                                    dropdown.getBoundingClientRect().bottom
                                );
                            }

                            frame.style.height =
                                Math.ceil(height + 8) + 'px';
                        }, 100);
                    };

                    new ResizeObserver(resize).observe(panel);

                    new MutationObserver(resize).observe(doc.body, {
                        childList: true,
                        subtree: true,
                        attributes: true
                    });

                    doc.addEventListener('click', resize);
                    doc.addEventListener('change', resize);

                    resize();
                }
            } catch (error) {
                console.warn('Layout adjustment:', error);
            }
        }

        if (frame) {
            frame.addEventListener('load', fixFrame);
            fixFrame();
        }

        return true;
    }

    const timer = setInterval(() => {
        if (applyLayout()) clearInterval(timer);
    }, 300);

    setTimeout(() => clearInterval(timer), 30000);
})();
/* V6 - Opponent damage against both attackers */
(() => {
    if (window !== window.top) return;

    function start() {
        const root = document.getElementById('du-root');
        const layout = document.getElementById('du-layout');

        if (!root || !layout) return false;

        const frame = layout.querySelector('iframe');
        if (!frame) return false;

        const output = document.createElement('div');

        output.id = 'du-incoming';
        output.style.cssText = `
            display:grid;
            grid-template-columns:repeat(2,minmax(0,1fr));
            gap:12px;
            max-width:780px;
            margin:12px 0;
        `;

        document.getElementById('du-moves').after(output);

        function update() {
            try {
                const child = frame.contentWindow;

                const attackers = [
                    new window.Pokemon(window.jQuery('#p1')),
                    new child.Pokemon(child.jQuery('#p1'))
                ];

                output.replaceChildren();

                attackers.forEach((attacker, i) => {
                    const opponent = new window.Pokemon(
                        window.jQuery('#p2')
                    );

                    const field = new window.Field();

                    const results = window.calculateAllMoves(
                        attacker, opponent, field
                    )[1];

                    const box = document.createElement('div');
                    const title = document.createElement('strong');

                    title.textContent =
                        opponent.name + ' vs. Attacker ' +
                        (i === 0 ? 'A' : 'B');

                    box.appendChild(title);

                    opponent.moves.forEach((move, j) => {
                        const row = document.createElement('div');

                        row.style.cssText =
                            'display:flex;align-items:center;gap:8px';

                        const button = document.createElement('button');
                        button.textContent = move.name;
                        button.style.width = '130px';

                        const damage = results[j].damage;

                        const rolls = Array.isArray(damage)
                            ? damage : [damage];

                        const text = document.createElement('span');

                        if (rolls.length &&
                            rolls.every(Number.isFinite) &&
                            (move.hits == null || move.hits === 1) &&
                            opponent.ability !== 'Parental Bond') {

                            const min = Math.min(...rolls);
                            const max = Math.max(...rolls);
                            const hp = attacker.maxHP;

                            text.textContent =
                                (min / hp * 100).toFixed(1) +
                                ' - ' +
                                (max / hp * 100).toFixed(1) +
                                '%';
                        } else {
                            text.textContent = 'Unsupported';
                        }

                        row.append(button, text);
                        box.appendChild(row);
                    });

                    output.appendChild(box);
                });

            } catch (error) {
                output.textContent =
                    'Incoming damage unavailable: ' +
                    error.message;
            }
        }

        let timer;

        function schedule() {
            clearTimeout(timer);
            timer = setTimeout(update, 250);
        }

        function bindFrame() {
            ['change', 'input', 'click', 'keyup']
                .forEach(event => {
                    frame.contentDocument.addEventListener(
                        event, schedule, true
                    );
                });

            schedule();
        }

        ['change', 'input', 'click', 'keyup']
            .forEach(event => {
                document.addEventListener(
                    event, schedule, true
                );
            });

        frame.addEventListener('load', bindFrame);
        bindFrame();

        return true;
    }

    const timer = setInterval(() => {
        if (start()) clearInterval(timer);
    }, 500);

    setTimeout(() => clearInterval(timer), 30000);
})();
/* V7 + V8 - Interactive matchups and native KO formatting */
(() => {
    if (window !== window.top) return;

    function start() {
        const $ = id => document.getElementById(id);

        const outgoing = $('du-moves');
        const layout = $('du-layout');

        if (!outgoing || !layout) return false;
        if ($('du-final-results')) return true;

        const frame = layout.querySelector('iframe');
        if (!frame) return false;

        const child = frame.contentWindow;

        if (!child.Pokemon || !child.jQuery) return false;

        const style = document.createElement('style');

        style.textContent = `
            #du-moves,
            #du-incoming,
            #du-summary,
            #du-selected-result,
            #du-v8-results {
                display: none !important;
            }

            #du-final-grid {
                display: grid;
                grid-template-columns:
                    repeat(2, minmax(0, 1fr));
                gap: 14px 24px;
                max-width: 900px;
                margin: 8px 0 16px;
            }

            #du-final-grid .matchup {
                min-width: 0;
            }

            #du-final-grid .matchup-title {
                margin-bottom: 4px;
                font-size: 11px;
            }

            #du-final-grid .move-row {
                display: flex;
                align-items: center;
                gap: 10px;
            }

            #du-final-grid button {
                width: 130px;
                min-height: 23px;
                flex-shrink: 0;
                background: #303238;
                border: 1px solid #838588;
                border-radius: 0;
                cursor: pointer;
                font: inherit;
            }

            #du-final-grid .move-row:first-of-type button {
                border-radius: 5px 5px 0 0;
            }

            #du-final-grid .move-row:last-of-type button {
                border-radius: 0 0 5px 5px;
            }

            #du-final-grid button.paired {
                background: #555;
            }

            #du-final-grid button.selected {
                background: #666;
                font-weight: bold;
                outline: 1px solid #ccc;
            }

            #du-final-results .damage-line {
                font-size: 13px;
                font-weight: bold;
                line-height: 1.5;
                margin: 8px 0 4px;
            }

            #du-final-results .damage-rolls {
                font-size: 11px;
                line-height: 1.5;
                overflow-wrap: anywhere;
                margin-bottom: 10px;
            }

            #du-final-results .result-label {
                font-size: 10px;
                opacity: .7;
                margin-top: 12px;
            }

            @media (max-width: 600px) {
                #du-final-grid {
                    gap: 8px;
                }

                #du-final-grid button {
                    width: 95px;
                }
            }
        `;

        document.head.appendChild(style);

        const output = document.createElement('div');
        output.id = 'du-final-results';

        output.innerHTML = `
            <div id="du-final-grid"></div>

            <div class="result-label">
                Selected move
            </div>

            <div class="damage-line"
                id="du-final-single"></div>

            <div class="damage-rolls"
                id="du-final-single-rolls"></div>

            <div class="result-label">
                Combined double-up damage
            </div>

            <div class="damage-line"
                id="du-final-double"></div>

            <div class="damage-rolls"
                id="du-final-double-rolls"></div>

            <div class="damage-rolls"
                id="du-final-ko-count"></div>
        `;

        outgoing.before(output);

        const grid = $('du-final-grid');

        let focused = {
            attacker: 0,
            reverse: false,
            move: 0
        };

        function getPokemon() {
            const w = frame.contentWindow;

            return [
                new window.Pokemon(
                    window.jQuery('#p1')
                ),
                new w.Pokemon(
                    w.jQuery('#p1')
                ),
                new window.Pokemon(
                    window.jQuery('#p2')
                )
            ];
        }

        function percent(value, hp) {
            return (
                Math.floor(value / hp * 1000) / 10
            ).toFixed(1);
        }

        function damageRange(rolls, hp) {
            const min = Math.min(...rolls);
            const max = Math.max(...rolls);

            return min + '-' + max + ' (' +
                percent(min, hp) + ' - ' +
                percent(max, hp) + '%)';
        }

        function probabilityText(p) {
            if (p < 0.001) return '<0.1%';
            if (p > 0.999) return '>99.9%';

            return Number(
                (p * 100).toFixed(1)
            ) + '%';
        }

        function koText(rolls, hp, doubleUp = false) {
            if (hp <= 0) {
                return 'target already fainted';
            }

            if (!rolls.some(d => d > 0)) {
                return 'no damage';
            }

            const frequency = new Map();

            for (const damage of rolls) {
                frequency.set(
                    damage,
                    (frequency.get(damage) || 0) + 1
                );
            }

            let distribution = new Map([[0, 1]]);

            const minimum = Math.min(...rolls);

            for (let hits = 1; hits <= 9; hits++) {
                const next = new Map();

                for (const [total, probability]
                    of distribution) {

                    for (const [damage, count]
                        of frequency) {

                        const sum = Math.min(
                            hp, total + damage
                        );

                        const chance =
                            probability * count /
                            rolls.length;

                        next.set(
                            sum,
                            (next.get(sum) || 0) + chance
                        );
                    }
                }

                distribution = next;

                const chance =
                    distribution.get(hp) || 0;

                if (chance > 0) {
                    const label = doubleUp
                        ? 'KO in ' + hits + ' turn' +
                            (hits === 1 ? '' : 's')
                        : hits === 1
                            ? 'OHKO'
                            : hits + 'HKO';

                    if (minimum * hits >= hp) {
                        return 'guaranteed ' + label;
                    }

                    return probabilityText(chance) +
                        ' chance to ' + label;
                }
            }

            return 'no KO within 9 ' +
                (doubleUp ? 'double-up turns' : 'hits');
        }

        function getRolls(result, move, source) {
            if (
                !result ||
                move.isOHKO ||
                ['Pain Split', 'Endeavor']
                    .includes(move.name) ||
                (move.hits != null && move.hits !== 1) ||
                source.ability === 'Parental Bond'
            ) {
                return null;
            }

            const rolls = Array.isArray(result.damage)
                ? result.damage.slice()
                : [result.damage];

            if (
                !rolls.length ||
                rolls.some(d =>
                    !Number.isInteger(d) || d < 0
                )
            ) {
                return null;
            }

            return rolls;
        }

        function calculate(index, reverse) {
            const mons = getPokemon();

            const attacker = mons[index];
            const ally = mons[1 - index];
            const opponent = mons[2];

            const source = reverse
                ? opponent : attacker;

            const target = reverse
                ? attacker : opponent;

            const maxHP = target.maxHP;
            const currentHP = target.curHP;

            const field = new window.Field();

            if (!reverse) {
                const which = index === 0 ? 'a' : 'b';

                const originalGetSide = field.getSide;

                field.getSide = function(i) {
                    const side =
                        originalGetSide.call(this, i);

                    if (i === 1) {
                        side.isHelpingHand = !!(
                            side.isHelpingHand ||
                            $('du-help-' + which)?.checked
                        );

                        side.isSingleTarget = !!(
                            side.isSingleTarget ||
                            $('du-single-' + which)?.checked
                        );
                    }

                    return side;
                };

                if (
                    typeof window.checkIntimidate
                        === 'function' &&
                    typeof field.getNeutralGas
                        === 'function' &&
                    !field.getNeutralGas() &&
                    ally.ability === 'Intimidate' &&
                    ally.abilityOn
                ) {
                    window.checkIntimidate(
                        ally, opponent
                    );
                }
            }

            const results = window.calculateAllMoves(
                attacker, opponent, field
            )[reverse ? 1 : 0];

            return source.moves.map((move, j) => ({
                source,
                target,
                move,
                maxHP,
                currentHP,
                rolls: getRolls(
                    results[j], move, source
                ),
                description:
                    results[j]?.description ||
                    results[j]?.desc
            }));
        }

        function selectedAttack(index) {
            const group = outgoing.children[index];

            if (!group) return 0;

            const buttons = [
                ...group.querySelectorAll('button')
            ];

            const active = buttons.findIndex(
                button =>
                    button.classList.contains('active')
            );

            return active < 0 ? 0 : active;
        }

        function description(result) {
            if (
                typeof result.description === 'string' &&
                result.description.includes(' vs. ')
            ) {
                return result.description.split(':')[0];
            }

            const item =
                result.source.item &&
                result.source.item !== 'None'
                    ? result.source.item + ' '
                    : '';

            return item +
                result.source.name + ' ' +
                result.move.name + ' vs. ' +
                result.target.name;
        }

        function renderGroup(results, index, reverse) {
            const box = document.createElement('div');
            box.className = 'matchup';

            const side = index === 0 ? 'A' : 'B';

            const title = document.createElement('div');
            title.className = 'matchup-title';

            title.textContent = reverse
                ? results[0].source.name +
                    ' → Attacker ' + side
                : 'Attacker ' + side + ': ' +
                    results[0].source.name +
                    ' → Opponent';

            box.appendChild(title);

            results.forEach((result, j) => {
                const row = document.createElement('div');
                row.className = 'move-row';

                const button =
                    document.createElement('button');

                button.type = 'button';
                button.textContent = result.move.name;

                if (
                    !reverse &&
                    selectedAttack(index) === j
                ) {
                    button.classList.add('paired');
                }

                if (
                    focused.attacker === index &&
                    focused.reverse === reverse &&
                    focused.move === j
                ) {
                    button.classList.add('selected');
                }

                button.onclick = () => {
                    focused = {
                        attacker: index,
                        reverse,
                        move: j
                    };

                    if (!reverse) {
                        outgoing.children[index]
                            ?.querySelectorAll('button')[j]
                            ?.click();
                    }

                    schedule();
                };

                const damage =
                    document.createElement('span');

                if (result.rolls) {
                    damage.textContent =
                        percent(
                            Math.min(...result.rolls),
                            result.maxHP
                        ) + ' - ' +
                        percent(
                            Math.max(...result.rolls),
                            result.maxHP
                        ) + '%';
                } else {
                    damage.textContent = 'Unsupported';
                }

                row.append(button, damage);
                box.appendChild(row);
            });

            grid.appendChild(box);
        }

        function renderSingle(result) {
            const line = $('du-final-single');
            const raw = $('du-final-single-rolls');

            if (!result?.rolls) {
                line.textContent =
                    'Unsupported move calculation.';
                raw.textContent = '';
                return;
            }

            line.textContent =
                description(result) + ': ' +
                damageRange(
                    result.rolls, result.maxHP
                ) + ' -- ' +
                koText(
                    result.rolls, result.currentHP
                );

            raw.textContent =
                '(' + result.rolls.join(', ') + ')';
        }

        function renderDouble(a, b) {
            const line = $('du-final-double');
            const raw = $('du-final-double-rolls');
            const count = $('du-final-ko-count');

            if (!a?.rolls || !b?.rolls) {
                line.textContent =
                    'Unsupported double-up combination.';
                raw.textContent = '';
                count.textContent = '';
                return;
            }

            const combined = [];

            for (const x of a.rolls) {
                for (const y of b.rolls) {
                    combined.push(x + y);
                }
            }

            combined.sort((x, y) => x - y);

            line.textContent =
                a.source.name + ' ' + a.move.name +
                ' + ' +
                b.source.name + ' ' + b.move.name +
                ' vs. ' + a.target.name + ': ' +
                damageRange(combined, a.maxHP) +
                ' -- ' +
                koText(combined, a.currentHP, true);

            // Display every combined damage roll,
            // including duplicate values.

            raw.textContent =
                '(' + combined.join(', ') + ')';

            const successful = combined.filter(
                damage => damage >= a.currentHP
            ).length;

            count.textContent =
                successful + '/' +
                combined.length +
                ' rolls KO the target this turn' +
                ' | Target HP: ' +
                a.currentHP + '/' + a.maxHP;
        }

        function refresh() {
            try {
                if (window.gen !== 10) {
                    throw new Error(
                        'Select CHAMP for double-up.'
                    );
                }

                const a = calculate(0, false);
                const againstA = calculate(0, true);

                const b = calculate(1, false);
                const againstB = calculate(1, true);

                grid.replaceChildren();

                renderGroup(a, 0, false);
                renderGroup(againstA, 0, true);
                renderGroup(b, 1, false);
                renderGroup(againstB, 1, true);

                const groups = [
                    [a, againstA],
                    [b, againstB]
                ];

                const selected =
                    groups[focused.attacker][
                        focused.reverse ? 1 : 0
                    ][focused.move];

                renderSingle(selected);

                renderDouble(
                    a[selectedAttack(0)],
                    b[selectedAttack(1)]
                );

            } catch (error) {
                $('du-final-single').textContent =
                    'Calculation unavailable: ' +
                    error.message;

                $('du-final-single-rolls').textContent =
                    '';

                $('du-final-double').textContent = '';
                $('du-final-double-rolls').textContent = '';
                $('du-final-ko-count').textContent = '';
            }
        }

        let refreshTimer;

        function schedule() {
            clearTimeout(refreshTimer);

            refreshTimer = setTimeout(
                refresh, 120
            );
        }

        const observer = new MutationObserver(schedule);

        observer.observe(outgoing, {
            childList: true
        });

        const incoming = $('du-incoming');

        if (incoming) {
            observer.observe(incoming, {
                childList: true
            });
        }

        function bindFrame() {
            const doc = frame.contentDocument;

            if (!doc) return;

            ['input', 'change', 'click', 'keyup']
                .forEach(event => {
                    doc.addEventListener(
                        event, schedule, true
                    );
                });

            schedule();
        }

        ['input', 'change', 'click', 'keyup']
            .forEach(event => {
                document.addEventListener(
                    event, e => {
                        if (!output.contains(e.target)) {
                            schedule();
                        }
                    }, true
                );
            });

        frame.addEventListener('load', bindFrame);

        bindFrame();
        schedule();

        return true;
    }

    const timer = setInterval(() => {
        if (start()) clearInterval(timer);
    }, 500);

    setTimeout(
        () => clearInterval(timer),
        30000
    );
})();
/* V9 - Chicken Test branding and readable damage rolls */
(() => {
    if (window !== window.top) return;

    const $ = id => document.getElementById(id);

    /* =====================================
       CUSTOM BRANDING
       ===================================== */

    function customize() {

        document.title = 'Chicken Test - VGC Calculator';

        const logo = document.querySelector('.header-logo');

        if (logo) {
            logo.innerHTML = `
                <a href="./" style="
                    font-size: 20px;
                    font-weight: bold;
                    text-decoration: none;
                    color: inherit;
                ">🐔 Chicken Test</a>
            `;
        }

        document.querySelectorAll('.header .nav a')
            .forEach(link => {

                if (link.textContent.trim() === 'Home') {
                    link.href = './';
                }

                if (link.textContent.trim() === 'GitHub Page') {
                    link.href =
                        'https://github.com/hvnchicken/test-dmg-calc';
                }
            });

        const wrapper = document.querySelector('body > .wrapper');

        if (!wrapper) return;

        const paragraphs = [...wrapper.children]
            .filter(node => node.tagName === 'P');

        paragraphs.forEach(p => {
            const text = p.textContent.trim();

            if (
                text.includes('calculator maintainenance by') ||
                text.includes('calculator maintenance by') ||
                text.includes('Regulation M-D') ||
                text.includes('If you like what we do here')
            ) {
                p.style.display = 'none';
            }

            if (!text && p.querySelector('br')) {
                p.style.display = 'none';
            }
        });

        if (!$('chicken-intro')) {

            const intro = document.createElement('p');

            intro.id = 'chicken-intro';
            intro.textContent = 'hallo chicken test';
            intro.style.margin = '12px 0';

            const separator = wrapper.querySelector('hr');

            if (separator) separator.after(intro);
        }

        if (!$('chicken-credits')) {

            const credits = document.createElement('footer');

            credits.id = 'chicken-credits';

            credits.style.cssText = `
                clear: both;
                padding: 20px 0;
                margin-top: 20px;
                border-top: 1px solid #444;
                font-size: 11px;
                opacity: .7;
            `;

            credits.innerHTML = `
                Based on
                <a href="https://github.com/nerd-of-now/NCP-VGC-Damage-Calculator">
                    Nerd of Now's NCP VGC Damage Calculator
                </a>
                and previous contributors.
                |
                <a href="https://github.com/hvnchicken/test-dmg-calc/blob/main/LICENSE">
                    MIT License & Copyright
                </a>
            `;

            wrapper.appendChild(credits);
        }
    }

    /* =====================================
       DAMAGE ROLL FORMATTING
       ===================================== */

    function setupDamageRolls() {

        const raw = $('du-final-double-rolls');
        const outgoing = $('du-moves');
        const layout = $('du-layout');

        if (!raw || !outgoing || !layout) return false;

        if ($('chicken-damage-rolls')) return true;

        const frame = layout.querySelector('iframe');

        if (!frame) return false;

        const style = document.createElement('style');

        style.textContent = `
            #chicken-damage-rolls {
                font-size: 11px;
                line-height: 1.6;
                margin: 8px 0 12px;
                overflow-wrap: anywhere;
            }

            #chicken-damage-rolls .roll-group {
                margin: 7px 0;
            }

            #chicken-damage-rolls .roll-title {
                font-weight: bold;
                margin-bottom: 2px;
            }

            #chicken-damage-rolls .attacker-a {
                color: #9abce4;
            }

            #chicken-damage-rolls .attacker-b {
                color: #d4b68c;
            }

            body:not(.dark)
            #chicken-damage-rolls .attacker-a {
                color: #245c98;
            }

            body:not(.dark)
            #chicken-damage-rolls .attacker-b {
                color: #92601f;
            }

            #chicken-damage-rolls details {
                margin: 6px 0;
            }

            #chicken-damage-rolls summary {
                cursor: pointer;
            }

            #chicken-combined-frequency {
                color: inherit;
                opacity: .85;
            }
        `;

        document.head.appendChild(style);

        const output = document.createElement('div');

        output.id = 'chicken-damage-rolls';

        output.innerHTML = `
            <div class="roll-group" id="chicken-group-a">
                <div class="roll-title attacker-a"
                    id="chicken-title-a"></div>
                <div id="chicken-rolls-a"></div>
            </div>

            <div class="roll-group" id="chicken-group-b">
                <div class="roll-title attacker-b"
                    id="chicken-title-b"></div>
                <div id="chicken-rolls-b"></div>
            </div>

            <div class="roll-group">
                <div class="roll-title">
                    Combined damage rolls
                </div>

                <div id="chicken-combined-frequency"></div>
            </div>

            <details>
                <summary id="chicken-roll-summary">
                    Show all combined damage rolls
                </summary>

                <div id="chicken-all-rolls"></div>
            </details>
        `;

        raw.after(output);

        function selectedAttack(index) {

            const group = outgoing.children[index];

            if (!group) return 0;

            const buttons = [
                ...group.querySelectorAll('button')
            ];

            const active = buttons.findIndex(
                button => button.classList.contains('active')
            );

            return active < 0 ? 0 : active;
        }

        function calculateAttacker(index) {

            const child = frame.contentWindow;

            const mons = [
                new window.Pokemon(
                    window.jQuery('#p1')
                ),

                new child.Pokemon(
                    child.jQuery('#p1')
                ),

                new window.Pokemon(
                    window.jQuery('#p2')
                )
            ];

            const attacker = mons[index];
            const ally = mons[1 - index];
            const opponent = mons[2];

            const field = new window.Field();

            const which = index === 0 ? 'a' : 'b';

            const originalGetSide = field.getSide;

            field.getSide = function(i) {

                const side = originalGetSide.call(this, i);

                if (i === 1) {

                    side.isHelpingHand = !!(
                        side.isHelpingHand ||
                        $('du-help-' + which)?.checked
                    );

                    side.isSingleTarget = !!(
                        side.isSingleTarget ||
                        $('du-single-' + which)?.checked
                    );
                }

                return side;
            };

            if (
                typeof window.checkIntimidate === 'function' &&
                typeof field.getNeutralGas === 'function' &&
                !field.getNeutralGas() &&
                ally.ability === 'Intimidate' &&
                ally.abilityOn
            ) {
                window.checkIntimidate(ally, opponent);
            }

            const moveIndex = selectedAttack(index);

            const results = window.calculateAllMoves(
                attacker,
                opponent,
                field
            )[0];

            const result = results[moveIndex];

            const rolls = Array.isArray(result.damage)
                ? result.damage.slice()
                : [result.damage];

            if (
                !rolls.length ||
                rolls.some(d =>
                    !Number.isInteger(d) || d < 0
                )
            ) {
                throw new Error('Unsupported damage rolls');
            }

            return {
                name: attacker.name,
                move: attacker.moves[moveIndex].name,
                rolls
            };
        }

        function refresh() {

            const text = raw.textContent.trim();

            // Use the existing combined damage result.
            if (!/^\(\d+(?:,\s*\d+)*\)$/.test(text)) {

                output.style.display = 'none';
                raw.style.display = '';

                return;
            }

            const combined = text
                .slice(1, -1)
                .split(',')
                .map(Number)
                .sort((a, b) => a - b);

            const frequency = new Map();

            combined.forEach(damage => {

                frequency.set(
                    damage,
                    (frequency.get(damage) || 0) + 1
                );
            });

            $('chicken-combined-frequency').textContent =
                [...frequency.entries()]
                    .map(([damage, count]) =>
                        damage + '×' + count
                    )
                    .join(', ');

            $('chicken-all-rolls').textContent =
                '(' + combined.join(', ') + ')';

            $('chicken-roll-summary').textContent =
                'Show all ' + combined.length +
                ' combined damage rolls';

            try {

                const a = calculateAttacker(0);
                const b = calculateAttacker(1);

                // Verify the individual rolls match
                // the existing combined calculation.

                const check = [];

                for (const x of a.rolls) {
                    for (const y of b.rolls) {
                        check.push(x + y);
                    }
                }

                check.sort((x, y) => x - y);

                const matches =
                    check.length === combined.length &&
                    check.every(
                        (value, index) =>
                            value === combined[index]
                    );

                if (!matches) {
                    throw new Error(
                        'Individual rolls do not match combined result'
                    );
                }

                $('chicken-title-a').textContent =
                    'Attacker A — ' + a.name +
                    ' (' + a.move + ')';

                $('chicken-rolls-a').textContent =
                    '(' + a.rolls.join(', ') + ')';

                $('chicken-title-b').textContent =
                    'Attacker B — ' + b.name +
                    ' (' + b.move + ')';

                $('chicken-rolls-b').textContent =
                    '(' + b.rolls.join(', ') + ')';

                $('chicken-group-a').style.display = '';
                $('chicken-group-b').style.display = '';

            } catch (error) {

                // Keep the original combined rolls available
                // if the individual breakdown cannot be verified.

                $('chicken-group-a').style.display = 'none';
                $('chicken-group-b').style.display = 'none';

                console.warn(
                    'Damage roll breakdown:', error
                );
            }

            raw.style.display = 'none';
            output.style.display = '';
        }

        let timer;

        function schedule() {

            clearTimeout(timer);

            timer = setTimeout(refresh, 100);
        }

        const observer = new MutationObserver(schedule);

        observer.observe(raw, {
            childList: true,
            characterData: true,
            subtree: true
        });

        schedule();

        return true;
    }

    /* =====================================
       INITIALIZATION
       ===================================== */

    function start() {

        customize();

        const timer = setInterval(() => {

            if (setupDamageRolls()) {
                clearInterval(timer);
            }

        }, 500);

        setTimeout(() => clearInterval(timer), 30000);
    }

    if (document.readyState === 'loading') {

        document.addEventListener(
            'DOMContentLoaded',
            start
        );

    } else {
        start();
    }
})();