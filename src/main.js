import { Game } from './game/game.js';
import { installDebug } from './game/debug.js';
const game = new Game();
window.__game = game;
game.init().then(() => installDebug(game)).catch(e => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f66;position:fixed;top:0;left:0;z-index:99">${e.stack}</pre>`); });
