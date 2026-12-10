# Hexxen 🎲🧙

A local, cosy but dangerous variant of Mexxen, now on your phone.

Forgot the dice at the bar? Throw realistic 3D dice on a shared virtual tavern table, everyone from their own phone and their own seat. Brought real dice? Tracker mode keeps scores, sips, the Witch and all the stats.

> Status: under construction. See [`docs/plan.md`](docs/plan.md).

## Rules

- [Official rules](docs/rules.md) (Bjorn H., tested with Sam d.M. and Tobias K.)
- [How the app applies the rules](docs/rules-engine.md)

## Structure

```
packages/engine   game rules in pure TypeScript (with tests)
apps/web          PWA with 3D table
apps/rooms        Cloudflare Worker for multi-device rooms (coming in M5)
docs/             rules, plan, decisions
```

## Development

```bash
nvm use            # Node 22
npm install
npm test           # all tests
npm run typecheck
npm run dev        # app locally
npm run build      # production build in apps/web/dist
```

Play responsibly. Water is fine too.
