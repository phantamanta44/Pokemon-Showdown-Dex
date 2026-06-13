const teamParser = new (class {
  getStatId(statName) {
    const id = toID(statName);
    return Dex.statNames.indexOf(id) >= 0 ? id : null;
  }
  parseExportedTeamLine(line, isFirstLine, set, aggressive) {
    if (isFirstLine) {
      let item;
      [line, item] = line.split(' @ ');
      if (item) {
        set.item = item;
        if (toID(set.item) === 'noitem') set.item = '';
      }
      if (line.endsWith(' (M)')) {
        set.gender = 'M';
        line = line.slice(0, -4);
      }
      if (line.endsWith(' (F)')) {
        set.gender = 'F';
        line = line.slice(0, -4);
      }
      if (line.endsWith(')') && line.includes('(')) {
        const [name, species] = line.slice(0, -1).split('(');
        set.species = Dex.species.get(species).name;
        set.name = name.trim();
      } else {
        set.species = Dex.species.get(line).name;
        set.name = '';
      }
    } else if (line.startsWith('Trait: ')) {
      line = line.slice(7);
      set.ability = aggressive ? toID(line) : line;
    } else if (line.startsWith('Ability: ')) {
      line = line.slice(9);
      set.ability = aggressive ? toID(line) : line;
    } else if (line === 'Shiny: Yes') {
      set.shiny = true;
    } else if (line.startsWith('Level: ')) {
      line = line.slice(7);
      set.level = +line;
    } else if (line.startsWith('Happiness: ')) {
      line = line.slice(11);
      set.happiness = +line;
    } else if (line.startsWith('Pokeball: ')) {
      line = line.slice(10);
      set.pokeball = aggressive ? toID(line) : line;
    } else if (line.startsWith('Hidden Power: ')) {
      line = line.slice(14);
      set.hpType = aggressive ? toID(line) : line;
    } else if (line.startsWith('Tera Type: ')) {
      line = line.slice(11);
      set.teraType = aggressive ? line.replace(/[^a-zA-Z0-9]/g, '') : line;
    } else if (line === 'Gigantamax: Yes') {
      set.gigantamax = true;
    } else if (line.startsWith('EVs: ')) {
      line = line.slice(5);
      const evLines = line.split('/');
      set.evs = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};
      for (const evLine of evLines) {
        const [statValue, statName] = evLine.trim().split(' ');
        const statid = this.getStatId(statName); //Dex.stats.getID(statName);
        if (!statid) continue;
        const value = parseInt(statValue);
        set.evs[statid] = value;
      }
    } else if (line.startsWith('IVs: ')) {
      line = line.slice(5);
      const ivLines = line.split('/');
      set.ivs = {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31};
      for (const ivLine of ivLines) {
        const [statValue, statName] = ivLine.trim().split(' ');
        const statid = this.getStatId(statName); //Dex.stats.getID(statName);
        if (!statid) continue;
        let value = parseInt(statValue);
        if (isNaN(value)) value = 31;
        set.ivs[statid] = value;
      }
    } else if (/^[A-Za-z]+ (N|n)ature/.test(line)) {
      let natureIndex = line.indexOf(' Nature');
      if (natureIndex === -1) natureIndex = line.indexOf(' nature');
      if (natureIndex === -1) return;
      line = line.substr(0, natureIndex);
      if (line !== 'undefined') set.nature = aggressive ? toID(line) : line;
    } else if (line.startsWith('-') || line.startsWith('~')) {
      line = line.slice(line.charAt(1) === ' ' ? 2 : 1);
      if (line.startsWith('Hidden Power [')) {
        const hpType = line.slice(14, -1);
        line = 'Hidden Power ' + hpType;
        if (!set.ivs && Dex.types.isName(hpType)) {
          set.ivs = {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31};
          const hpIVs = Dex.types.get(hpType).HPivs || {};
          for (const statid in hpIVs) {
            set.ivs[statid] = hpIVs[statid];
          }
        }
      }
      if (line === 'Frustration' && set.happiness === undefined) {
        set.happiness = 0;
      }
      set.moves.push(line);
    }
  }
  /** Accepts a team in any format (JSON, packed, or exported) */
  import(buffer, aggressive) {
    const sanitize = toID; //aggressive ? toID : Dex.getName;
    if (buffer.startsWith('[')) {
      try {
        const team = JSON.parse(buffer);
        if (!Array.isArray(team)) throw new Error(`Team should be an Array but isn't`);
        for (const set of team) {
          set.name = sanitize(set.name);
          set.species = sanitize(set.species);
          set.item = sanitize(set.item);
          set.ability = sanitize(set.ability);
          set.gender = sanitize(set.gender);
          set.nature = sanitize(set.nature);
          const evs = {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0};
          if (set.evs) {
            for (const statid in evs) {
              if (typeof set.evs[statid] === 'number') evs[statid] = set.evs[statid];
            }
          }
          set.evs = evs;
          const ivs = {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31};
          if (set.ivs) {
            for (const statid in ivs) {
              if (typeof set.ivs[statid] === 'number') ivs[statid] = set.ivs[statid];
            }
          }
          set.ivs = ivs;
          if (!Array.isArray(set.moves)) {
            set.moves = [];
          } else {
            set.moves = set.moves.map(sanitize);
          }
        }
        return team;
      } catch {}
    }

    const lines = buffer.split("\n");

    const sets = [];
    let curSet = null;

    while (lines.length && !lines[0]) lines.shift();
    while (lines.length && !lines[lines.length - 1]) lines.pop();

    if (lines.length === 1 && lines[0].includes('|')) {
      return this.unpack(lines[0]);
    }
    for (let line of lines) {
      line = line.trim();
      if (line === '' || line === '---') {
        curSet = null;
      } else if (line.startsWith('===')) {
        // team backup format; ignore
      } else if (!curSet) {
        curSet = {
          name: '', species: '', item: '', ability: '', gender: '',
          nature: '',
          evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0},
          ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31},
          level: 50, //100,
          moves: [],
        };
        sets.push(curSet);
        this.parseExportedTeamLine(line, true, curSet, aggressive);
      } else {
        this.parseExportedTeamLine(line, false, curSet, aggressive);
      }
    }
    return sets;
  }
})();
const PokePastePanel = Panels.Panel.extend({
	minWidth: 639,
	maxWidth: 639,
	sidebarWidth: 280,
	initialize: function(id1, id2) {
    this.$el.html("");
    const party1 = $("<div class=\"party\"></div>");
    this.$el.append(party1);
    this.loadParty(party1, id1);
    if (id2) {
      const party2 = $("<div class=\"party\"></div>");
      this.$el.append(party2);
      this.loadParty(party2, id2);
    }
	},
  loadParty: function(target, id) {
    $.ajax(`https://pokepast.es/${id}/json`, { dataType: "json" }).done(this.renderParty.bind(this, target));
  },
  renderType: function(type) {
    const typeId = toID(type)
    return `<a class="party-mon-type" href="/types/${typeId}" data-target="push">${Dex.getTypeIcon(typeId)}</a>`;
  },
  renderItem: function(item) {
    const itemId = toID(item);
    const icon = `<span class="party-mon-item-icon"><div class="itemicon" style="${Dex.getItemIcon(itemId)}"/></span>`;
    return `<a href="/items/${itemId}" data-target="push">${icon}${item}</a>`;
  },
  renderMove: function(moveName) {
    const moveId = toID(moveName);
    const move = BattleMovedex[moveId];
    return `
      <a href="/moves/${moveId}" data-target="push">
        <div class="party-mon-move">
          <div class="move-name">${move.name}</div>
          <div class="move-type">${Dex.getTypeIcon(move.type)}</div>
          <div class="move-type">${Dex.getCategoryIcon(move.category)}</div>
          <div class="move-num">${move.basePower > 0 ? move.basePower : "-"}</div>
          <div class="move-num">${move.accuracy === true ? "-" : `${move.accuracy}%`}</div>
        </div>
      </a>
    `;
  },
  renderParty: function(target, party) {
    const entries = teamParser.import(party.paste);
    const monElems = [];
    for (const entry of entries) {
      const monId = toID(entry.species);
      const mon = BattlePokedex[monId] || (function() {
        console.warn(`Unknown pokémon: ${entry.species}`);
        return {};
      })();
      monElems.push(`
        <div class="party-mon">
          <div class="party-mon-head">
            <div class="party-mon-icon">
              <a href="/pokemon/${monId}" data-target="push">
                <div class="picon" style="${Dex.getPokemonIcon(mon)}"/>
              </a>
            </div>
            <div class="party-mon-details">
              <div>
                <div class="party-mon-species">
                  <a href="/pokemon/${monId}" data-target="push">${mon.name}</a>
                </div>
              </div>
              <div>
                <div class="party-mon-types">${mon.types.map(t => this.renderType(t)).join("")}</div>
                <div class="party-mon-tera">(&sext;${this.renderType(entry.teraType)})</div>
              </div>
              <div>
                <div class="party-mon-abilty">
                  <a href="/abilities/${toID(entry.ability)}" data-target="push">${entry.ability}</a>
                </div>
                <div class="party-mon-divider">|</div>
                <div class="party-mon-item">${this.renderItem(entry.item)}</div>
              </div>
            </div>
          </div>
          <div class="party-mon-moves">${entry.moves.map(m => this.renderMove(m)).join("")}</div>
        </div>
      `);
    }
    target.html(`
      <div class="party-name">${party.title}</div>
      <div class="party-author">${party.author}</div>
      <div class="party-mons">${monElems.join("")}</div>
    `);
  }
});
