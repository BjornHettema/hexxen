# Hexxen 🎲🧙

Een lokale, gezellige doch gevaarlijke variant op Mexxen, nu op je telefoon.

**NL:** Dobbelstenen vergeten in de bar? Gooi realistische 3D-stenen op een gedeelde virtuele tavern-tafel, ieder vanaf z'n eigen telefoon en z'n eigen plek aan tafel. Wel stenen mee? Dan houdt de tracker-modus scores, slokken, de Heks en alle stats bij.

**EN:** Forgot the dice at the bar? Throw realistic 3D dice on a shared virtual tavern table, everyone from their own phone and their own seat. Brought real dice? Tracker mode keeps scores, sips, the Witch and all the stats.

> Status: in opbouw. Zie [`docs/plan.md`](docs/plan.md).

## Spelregels

- [Officiële spelregels](docs/spelregels.md) (Bjorn H., getest met Sam d.M. en Tobias K.)
- [Hoe de app de regels uitvoert](docs/regels-engine.md)

## Structuur

```
packages/engine   spelregels in pure TypeScript (met tests)
apps/web          PWA met 3D-tafel
apps/rooms        Cloudflare Worker voor multi-device rooms (komt in M5)
docs/             regels, plan, beslissingen
```

## Ontwikkelen

```bash
nvm use            # Node 22
npm install
npm test           # alle tests
npm run typecheck
npm run dev        # app lokaal
npm run build      # productie-build in apps/web/dist
```

Speel verantwoord. Water mag ook.
