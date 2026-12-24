import { readFileSync } from 'node:fs'
import { stops, km, pickSign } from './local.mjs'
import { games, playGame } from '../arcade.mjs'

const pick = list => list[Math.floor(Math.random()*list.length)]
const github = repo => 'https://github.com/' + repo
const cache = new Map()
function data(name) {
  if (!cache.has(name)) cache.set(name, JSON.parse(readFileSync(new URL(name+'.json', import.meta.url), 'utf8')))
  return cache.get(name)
}
function clean(value, limit = 100) {
  if (typeof value !== 'string' || !value.trim()) throw Error('缺少素材')
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0,limit)
}
async function online(load, fallback) {
  try { return await load() }
  catch { return { ...fallback, local:true } }
}
const json = async (read, url) => JSON.parse(await read(url))

function city() {
  const cities = Object.keys(stops)
  const from = pick(cities)
  const to = pick(cities.filter(x=>x!==from))
  return { title:from+' → '+to, material:'鱼邮地图 · 两站直线约 '+km(stops[from],stops[to])+' 公里',
    url:github('Liyo-2/dsh-fish-travel') }
}
function fortune() {
  const { sign } = pickSign(data('signs'), '今日出游')
  return { title:'第 '+sign.number+' 签 · '+sign.title, material:sign.poem.join('，'), url:github('shuxidemosheng/dsh-almanac') }
}
function pig() {
  const scene = pick(Object.keys(data('pig')))
  const names = { play:'陪玩', pet:'摸摸头', eat:'开饭', bathe:'洗澡', gift:'送礼', wake:'叫醒小猪' }
  return { title:'小猪来访 · '+names[scene], material:'小猪说：'+pick(data('pig')[scene]), url:github('CLICGGER-TYPES/dsh-piggy') }
}
function stars() {
  const [hip,mag,lon,dec] = pick(data('stars'))
  return { title:'星图上的 HIP '+hip, material:'视星等 '+mag+'，赤经 '+((lon+360)%360/15).toFixed(2)+' 小时，赤纬 '+dec+'°',
    url:github('ofrohn/d3-celestial') }
}
function avatar() {
  const seed = pick(['Koi','Mochi','Bubble','Lotus','Coral'])+'-'+Math.floor(Math.random()*10000)
  const [name,color] = pick([['薄荷','b2dfdb'],['晚霞','ffccbc'],['浅海','bbdefb']])
  return { title:name+'色的机器人 · '+seed, material:'用 DiceBear Bottts 配了一枚'+name+'色背景的机器人头像。打开链接可查看。',
    url:'https://api.dicebear.com/9.x/bottts/svg?seed='+seed+'&backgroundColor='+color }
}
function museum(read) {
  const [id,title,artist,date] = pick([[436535,'Wheat Field with Cypresses','Vincent van Gogh',1889],
    [436121,'A Woman Seated beside a Vase of Flowers','Edgar Degas',1865]])
  const url = 'https://www.metmuseum.org/art/collection/search/'+id
  return online(async () => {
    const art = await json(read,'https://collectionapi.metmuseum.org/public/collection/v1/objects/'+id)
    if (art.objectID !== id) throw Error()
    return { title:clean(art.title), material:[art.artistDisplayName,art.objectDate,art.medium,art.department].map(s=>clean(s)).join(' · '), url }
  }, { title, material:artist+' · '+date+' · 布面油画', url })
}
function nature(read) {
  const [id,title,latin] = pick([[41944,'猫科','Felidae'],[41636,'熊科','Ursidae'],[47213,'天蛾科','Sphingidae']])
  const url = 'https://www.inaturalist.org/taxa/'+id
  return online(async () => {
    const row = (await json(read,'https://api.inaturalist.org/v1/taxa/'+id+'?locale=zh-CN')).results[0]
    if (row.id !== id || !Number.isSafeInteger(row.observations_count)) throw Error()
    return { title, material:clean(row.name)+' · 平台记录了 '+row.observations_count+' 次观察', url }
  }, { title, material:'自然图鉴 · '+latin, url })
}
function race(read) {
  const [season,round,title,podium] = pick([[2024,1,'巴林大奖赛','Verstappen / Pérez / Sainz'],[2023,8,'加拿大大奖赛','Verstappen / Alonso / Hamilton']])
  const url = 'https://api.jolpi.ca/ergast/f1/'+season+'/'+round+'/results.json?limit=3'
  const result = top => ({ title:season+' 年 '+title, material:'历史赛果，前三名依次为 '+top, url })
  return online(async () => {
    const race = (await json(read,url)).MRData.RaceTable.Races[0]
    if (+race.season!==season || +race.round!==round || race.Results.length!==3) throw Error()
    return result(race.Results.map(r=>clean(r.Driver.familyName)+'（'+clean(r.Constructor.name)+'）').join(' / '))
  }, result(podium))
}
function radio(read) {
  const station = (title,material,id) => ({ title, material, url:'https://www.radio-browser.info/history/'+id })
  return online(async () => {
    const row = pick(await json(read,'https://de1.api.radio-browser.info/json/stations/topclick/15'))
    if (!/^[a-f0-9-]{36}$/i.test(row.stationuuid)) throw Error()
    return station(clean(row.name), clean(row.country)+' · '+clean(row.tags), row.stationuuid)
  }, station('Classic Vinyl HD','美国 · 爵士乐、摇摆乐、老唱片','d1a54d2e-623e-4970-ab11-35f7b56c5ec3'))
}
function book(read) {
  const [repo,title,line] = pick([
    ['jane-austen_pride-and-prejudice','傲慢与偏见','It is a truth universally acknowledged, that a single man in possession of a good fortune, must be in want of a wife.'],
    ['herman-melville_moby-dick','白鲸','Call me Ishmael.'],
    ['arthur-conan-doyle_the-hound-of-the-baskervilles','巴斯克维尔的猎犬','Mr. Sherlock Holmes, who was usually very late in the mornings…'],
  ])
  const url = github('standardebooks/'+repo)
  return online(async () => {
    const chapter = await read('https://raw.githubusercontent.com/standardebooks/'+repo+'/master/src/epub/text/chapter-1.xhtml')
    return { title, material:clean(chapter.match(/<p>([\s\S]*?)<\/p>/)[1].replace(/<[^>]+>/g,''),320), url }
  }, { title, material:line, url })
}
function comedy(read) {
  const url = github('15Dkatz/official_joke_api')
  return online(async () => {
    const jokes = await json(read,'https://raw.githubusercontent.com/15Dkatz/official_joke_api/master/jokes/index.json')
    const row = pick(jokes.filter(j=>j.type==='programming'))
    return { title:clean(row.setup,140), material:clean(row.punchline,160), url }
  }, pick([{ title:'吉他手为什么会写代码？',material:'擅长用 C# 即兴演奏。',url },
    { title:'布尔值的好处是什么？',material:'就算猜错了，也只差一个比特。',url }]))
}
function expo(read) {
  const base = 'https://hacker-news.firebaseio.com/v0/'
  const item = (id,title) => ({ title, material:'Show HN 创作者展台 · 项目标题', url:'https://news.ycombinator.com/item?id='+id })
  return online(async () => {
    const id = pick((await json(read,base+'showstories.json')).slice(0,25))
    if (!Number.isSafeInteger(id) || id<=0) throw Error()
    const story = await json(read,base+'item/'+id+'.json')
    if (story.id!==id || story.type!=='story' || story.dead || story.deleted) throw Error()
    return item(id,clean(story.title))
  },item(51022963,'Inferrax · 用 Rust 和 Metal 开发的模型引擎'))
}

// 每个一级入口只出现一次。子项目、展品和游戏成绩只在选中后生成。
function route(label,summary,gift,note,activity,get) {
  return { label,summary,gift,note,activity,get }
}
export const outings = {
  games:route('玩游戏','从 13 款小游戏里挑一款，带回战绩','游戏币','快到我的回合了。','根据实际战绩写一个难忘瞬间，保留关键数字，不篡改胜负。',async () => {
    const game = pick(Object.keys(games))
    return { ...await playGame(game), game }
  }),
  city:route('城市漫游','沿鱼邮地图去另一座城市','旅行邮戳','地图上又多了一条线。','沿地图想象一次旅行，写抵达时想做的第一件事，里程仅为直线估算。',city),
  fortune:route('抽支签','翻一张传统签诗，读个彩头','红绳结','签筒轻轻响了一声。','挑签诗里的一个意象写趣事，只作民俗娱乐，不预测吉凶。',fortune),
  pig:route('陪小猪玩','和小猪即兴接一句话','小猪贴纸','有个圆鼻子在拱我的尾巴。','根据台词演一段虚拟互动，别声称改变了真实宠物存档。',pig),
  stars:route('看星星','在亮星图里找一颗星','口袋星图','找到一颗很亮的星。','从星表选出的这颗星出发，给它取个昵称，别声称实地观测。',stars),
  avatar:route('做头像','定制一枚机器人头像','像素徽章','我选好了背景色。','根据背景色和编号给机器人取名，邀请主人打开链接看成品，别编造没见过的细节。',avatar),
  museum:route('逛美术馆','翻看大都会博物馆的馆藏卡','画展门票','我在一幅画的名字前停了很久。','根据馆藏卡写一条私人展签，区分想象和作品信息，不声称看过原画。',museum),
  nature:route('自然观察','翻图鉴，认识一个动物家族','观察手册','刚翻开动物图鉴。','按分类资料挑一种想认识的动物，说想观察的行为，不捏造目击记录。',nature),
  race:route('追赛车','翻 F1 赛果，复盘领奖台','方格旗','领奖台上有三个位置。','用中文聊这场历史比赛前三名，保留名次，不虚构实况。',race),
  radio:route('电台漫游','翻世界电台目录，选一台送给你','点歌卡','旋钮转到了远方。','根据电台标签写一句推荐和想象中的开场白，没有收听音频，不要说听过。',radio),
  book:route('逛书店','试读一本经典小说的开头','藏书票','这本书的第一行勾住了我。','读开头片段，写下第一印象和想问作者的问题，不剧透或声称读完全书。',book),
  comedy:route('听冷笑话','翻程序员段子，试试能不能讲笑你','笑脸印章','我先忍住不笑。','把这条笑话用中文讲给主人，点出双关，别照搬英文。',comedy),
  expo:route('逛创意展','去 Show HN 发现新作品','参观证','有个展台的名字挺有意思。','仅凭项目标题想一个好玩的用途，不声称用过或联系过作者。',expo),
}
