(() => {
  'use strict';
  const games = {
    chess: ['国际象棋', 'Stockfish 网页分析', '右侧为 Stockfish 的候选走法与搜索深度'],
    xiangqi: ['中国象棋', '浏览器内置搜索', '右侧为内置搜索返回的候选走法和变化线'],
    gomoku: ['五子棋', '浏览器内置搜索', '棋盘上标有候选落点，右侧为内置搜索评分'],
    go: ['围棋', '浏览器内置分析', '棋盘上标有候选落点，右侧为内置分析的启发分'],
  };
  const tabs = document.querySelector('.game-tabs');
  const buttons = Array.from(tabs.querySelectorAll('button'));
  const panel = document.querySelector('#app-preview');
  const shot = document.querySelector('#preview-shot');
  const link = document.querySelector('#preview-link');
  const cta = document.querySelector('#preview-cta');
  const engine = document.querySelector('#preview-engine');
  let selected = buttons[0];
  panel.setAttribute('role', 'tabpanel');
  panel.setAttribute('aria-labelledby', selected.id);
  tabs.hidden = false;

  function activate(button, focus = false) {
    if (focus) button.focus();
    if (selected === button) return;
    const game = button.dataset.game;
    const [name, label, alt] = games[game];
    selected.setAttribute('aria-selected', 'false');
    selected.tabIndex = -1;
    selected = button;
    selected.setAttribute('aria-selected', 'true');
    selected.tabIndex = 0;
    panel.setAttribute('aria-labelledby', button.id);
    shot.src = './images/launch/' + game + '.webp';
    shot.alt = 'CEL ' + name + '网页实拍，' + alt;
    link.href = cta.href = './play/?game=' + game;
    link.setAttribute('aria-label', '打开' + name);
    cta.firstChild.nodeValue = '打开' + name + ' ';
    engine.textContent = name + ' / ' + label;
  }

  tabs.addEventListener('click', event => {
    if (buttons.includes(event.target)) activate(event.target);
  });
  tabs.addEventListener('keydown', event => {
    const index = buttons.indexOf(event.target);
    if (index === -1) return;
    const key = event.key;
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
    event.preventDefault();
    const next = key === 'Home' ? 0 : key === 'End' ? buttons.length - 1 :
      (index + (key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length;
    activate(buttons[next], true);
  });
})();
