(() => {
  const selector = document.querySelector('.room-tabs');
  if (!selector) return;
  const examples = {
    xiangqi: ['中国象棋','Pikafish','逐步复盘；从历史局面另开分支试一手。'],
    chess: ['国际象棋','Stockfish 19','看候选箭头、变化线和局势，或导出 PGN。'],
    gomoku: ['五子棋','Rapfi','在 15 路棋盘上查看候选落点与变化。'],
    go: ['围棋','KataGo','9、13 或 19 路；终局时可核对死子并面积计分。'],
    reversi: ['黑白棋','Egaroucid','跟 AI 对弈，比较候选点的预计子差。'],
    ultimate: ['终极井字棋','Ninefold','看下一步要去哪个小盘，比较四个候选落点。'],
  };
  const tabs = [...selector.querySelectorAll('button')];
  const panel = document.getElementById('board-panel');
  const image = document.getElementById('preview-shot');
  const zoom = document.getElementById('shot-link');
  const game = document.getElementById('game-label');
  const engine = document.getElementById('engine-label');
  const detail = document.getElementById('preview-detail');
  let index = 0;
  const activate = (next, focus = false) => {
    index = next;
    const tab = tabs[index];
    tabs.forEach((item,i) => { item.setAttribute('aria-selected', String(i === index)); item.tabIndex = i === index ? 0 : -1; });
    if (focus) tab.focus();
    const [name, engineName, description] = examples[tab.dataset.game];
    panel.setAttribute('aria-labelledby', tab.id);
    image.src = './images/studio/' + tab.dataset.game + '.png';
    zoom.href = image.src;
    image.alt = 'CEL Windows 实拍：' + name + '的对局工作台';
    game.textContent = name; engine.textContent = engineName; detail.textContent = description;
  };
  selector.setAttribute('role', 'tablist');
  panel.setAttribute('role', 'tabpanel');
  tabs.forEach((tab,i) => {
    tab.setAttribute('role','tab');
    tab.addEventListener('click', () => activate(i));
    tab.addEventListener('keydown', event => {
      const actions = {
        ArrowRight:(index+1)%tabs.length,
        ArrowLeft:(index+tabs.length-1)%tabs.length,
        Home:0, End:tabs.length-1,
      };
      if (!Object.hasOwn(actions,event.key)) return;
      event.preventDefault(); activate(actions[event.key], true);
    });
  });
  selector.hidden = false;
  activate(0);
})();
