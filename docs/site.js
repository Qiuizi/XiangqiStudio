(() => {
  'use strict';
  const games = {
    chess: ['国际象棋', 'Stockfish 网页分析', '白方视角的西班牙开局'],
    xiangqi: ['中国象棋', '浏览器内置搜索', '红方在下的标准开局，含楚河汉界和九宫'],
    gomoku: ['五子棋', '浏览器内置搜索', '十五路棋盘中盘局面，黑白棋子落在交点'],
    go: ['围棋', '浏览器内置分析', '十九路棋盘开局，四角已落子'],
    reversi: ['黑白棋', '浏览器内置搜索', '八乘八棋盘实战局面，黑白棋子落在方格中心'],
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
    shot.src = './images/boards/' + game + '.webp';
    shot.alt = 'CEL ' + name + '棋盘实拍，' + alt;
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
