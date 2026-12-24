// 只按白名单加载所选项目的规则，使用临时存档。回合上限避免宿主长时间阻塞。
export const games = {
  fishing: ['塘边钓鱼','看漂收线，数数今天的鱼获','软木浮漂','鱼漂刚刚动了一下，嘘。'],
  farm: ['萝卜农场','翻土浇水，赶一趟丰收市集','萝卜种子','地里冒出了第一片叶子。'],
  stoneskip: ['打水漂','选角度蓄力，挑战连跳','扁鹅卵石','我挑了块又扁又圆的石头。'],
  burger: ['汉堡小店','记住订单，限时叠汉堡','迷你餐盒','厨房的铃铛响个不停。'],
  pottery: ['陶艺工坊','照着样品拉坯，开窑看分数','陶土小杯','尾巴上沾了一点陶泥。'],
  colormix: ['调色实验室','用三原色还原目标色','手涂色卡','今天的颜色还没干。'],
  claw: ['抓娃娃','瞄准落爪，试试五次机会','小熊挂件','玻璃柜里有只熊在看我。'],
  bowling: ['保龄球馆','试投一球，看能击倒几瓶','球瓶徽章','这里连脚步声都有回音。'],
  darts: ['飞镖靶场','三镖一轮，比一比准头','靶心贴纸','我先屏住呼吸瞄一瞄。'],
  penaltykick: ['点球大战','轮流射门和扑救，决出胜负','迷你球衣','哨声响了，轮到我上场。'],
  maze: ['迷宫探险','生成新迷宫，寻找最短路线','迷宫地图','这条岔路有点眼熟。'],
  gomoku: ['五子棋','和电脑对弈，抢先连成五子','白玉棋子','棋盘边围了好几圈。'],
  othello: ['黑白棋','抢占角落，翻转对手的棋子','双面棋扣','一落子，棋盘就变了颜色。'],
}

const play = {
  fishing(g, seed) {
    const s = g.createFishing(seed)
    for (let i=0; i<3000 && s.phase !== 'over'; i++) g.stepFishing(s, 40, s.phase === 'bite' || (s.phase === 'fight' && s.tension < 78))
    return '钓到 ' + s.catches + ' 条鱼，断线 ' + s.breaks + ' 次，得分 ' + s.score
  },
  farm(g, seed) {
    const s = g.createFarmState(seed, 0)
    let count = 0
    for (let n=0; n<g.DAY_TICKS && s.phase === 'playing'; n++) {
      for (const [i,tile] of s.tiles.entries()) {
        if (tile.state === 'wasteland') g.actOnTile(s,i)
        if (tile.state === 'tilled') g.actOnTile(s,i)
        if (tile.state === 'planted' && tile.waterCount < tile.waterNeed) g.actOnTile(s,i)
        if (tile.state === 'mature' && g.actOnTile(s,i) === 'harvested') count++
      }
      g.tickFarm(s)
    }
    return '收获 ' + count + ' 根萝卜，农场余额 ' + s.money + ' 游戏币'
  },
  stoneskip(g, seed, rng) {
    const s = g.createState(rng)
    const angle = 6 + Math.floor(rng()*14)
    g.setAngle(s, angle*Math.PI/180)
    g.setCharge(s,true)
    for (let i=0; i<100 && s.power<0.88; i++) g.step(s,0.01)
    g.setCharge(s,false)
    for (let i=0; i<1800 && s.stone; i++) g.step(s,1/120)
    return '投掷角度 ' + angle + '°，水面连跳 ' + s.bounces + ' 次'
  },
  burger(g, seed, rng) {
    const s = g.createBurgerState(seed)
    for (let i=0; i<5 && s.phase !== 'over'; i++) {
      const order = [...s.order]
      g.skipShow(s)
      for (const item of order) {
        g.tickBurger(s,300+Math.floor(rng()*800))
        if (s.phase !== 'building') break
        g.stackIngredient(s,item)
      }
    }
    return '完成 ' + s.ordersServed + ' 份订单，得分 ' + s.score
  },
  pottery(g, seed, rng) {
    const s = g.createState(rng)
    const n = s.bands.length
    for (let i=0; i<n; i++) {
      g.step(s,0,false,i-s.workBand)
      const aim = s.target[i] - rng()*3
      for (let j=0; j<160 && s.bands[i]<aim; j++) g.step(s,1/60,true,0)
    }
    g.firePiece(s)
    return '拉坯 ' + n + ' 段，第一件陶器得分 ' + s.score
  },
  colormix(g, seed) {
    const { target, config, name } = g.makeLevel(seed, seed%g.LEVELS.length)
    let best = Infinity, drops
    for (let n=1; n<=config.maxDrops; n++) {
      for (let r=0; r<=n; r++) for (let y=0; y<=n-r; y++) {
        const mix = [...Array(r).fill(0),...Array(y).fill(1),...Array(n-r-y).fill(2)]
        const delta = g.colorDistance(g.mixColor(mix),target)
        if (delta < best) { best = delta; drops = [r,y,n-r-y] }
      }
      if (!best) break
    }
    return '目标色「' + name + '」，红黄蓝各用 ' + drops.join('/') + ' 滴，色差 ' + best.toFixed(1)
  },
  claw(g, seed) {
    const s = g.createClaw(seed)
    let target
    for (let i=0; i<3000 && s.round===0 && s.phase!=='over'; i++) {
      g.stepClaw(s,20)
      if (s.phase === 'aimX') target = s.dolls.find(d=>Math.abs(d.x-s.clawX)<7)
      if ((s.phase==='aimX' && target) || (s.phase==='aimZ' && target && Math.abs(target.z-s.clawZ)<0.04)) g.pressClaw(s)
    }
    return '抓到 ' + s.totalGrabs + ' 个娃娃，得分 ' + s.score
  },
  bowling(g, seed, rng) {
    const s = g.createLevel(1,seed)
    s.power = 0.7+rng()*0.3
    s.aimAngle = (rng()-0.5)*0.1
    g.throwBall(s)
    for (let i=0; i<1800 && s.phase==='rolling'; i++) g.step(s,1/120)
    return '第一球击倒 ' + s.rolls[0] + ' 个球瓶'
  },
  darts(g, seed, rng) {
    const s = g.createDartsState(seed,false)
    const points = Array.from({length:3}, (_,i) => {
      const a = g.aiAim(s.human.remaining,rng)
      return g.throwDart(s,a.x,a.y,i+rng()).points
    })
    return '三镖分别得到 ' + points.join('、') + ' 分'
  },
  penaltykick(g, seed, rng) {
    const s = g.newMatch(seed,1)
    for (let i=0; i<60 && s.phase!=='over'; i++) {
      const zone = Math.floor(rng()*g.ZONE_LABELS.length)
      if (s.phase==='shoot') g.confirmShoot(s,zone,0.65+0.3*rng())
      else g.confirmDive(s,zone)
    }
    return '我方 ' + s.playerGoals + ' 比 ' + s.aiGoals + '，扑出 ' + s.playerSaves + ' 球'
  },
  maze(g, seed) {
    const size = 7 + seed%8
    return size + '×' + size + ' 迷宫，起点到出口最短 ' + g.solveLength(g.generateMaze(seed,size,size)) + ' 步'
  },
  gomoku(g, seed) {
    const s = g.createGomokuState()
    g.place(s,5+seed%5,5+Math.floor(seed/5)%5)
    let turns = 1
    while (!s.over && turns < g.SIZE*g.SIZE) {
      // 上游 AI 固定执白，交换棋色后给黑方计算应手。
      const view = s.turn === 2 ? s : { ...s, board:s.board.map(row=>row.map(v=>v ? 3-v : v)) }
      const m = g.chooseAiMove(view)
      if (!m || !g.place(s,m.r,m.c)) break
      turns++
    }
    return '我执黑，共下 ' + turns + ' 手，' + ['和棋','黑胜','白胜'][s.winner]
  },
  othello(g, seed) {
    const s = g.createOthelloState()
    for (let i=0; i<128 && !s.over; i++) {
      const moves = g.legalMoves(s,s.turn)
      const m = i<6 ? moves[(seed >>> (i*5)) % moves.length] : g.chooseAiMove(s)
      if (m) g.place(s,m.r,m.c)
      else g.passTurn(s)
    }
    const count = c => s.board.flat().filter(v=>v===c).length
    return '我执黑，终盘黑子 ' + count(1) + ' 枚，白子 ' + count(2) + ' 枚'
  },
}

export async function playGame(id, seed = Math.floor(Math.random()*0x100000000)) {
  if (!Object.hasOwn(games,id)) throw Error('未知游戏')
  const g = await import('./arcade/' + id + '.mjs')
  const score = play[id](g,seed,g.mulberry32?.(seed))
  return {
    title:games[id][0] + ' · ' + score, material:score,
    url:'https://github.com/lhh010/dsh-minigames/tree/7c2ebc00f195a368023fe04381d45845575ba035/src/client/games/' + id,
  }
}
