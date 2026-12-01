const ICON=`<svg viewBox="0 0 128 128"><rect x="4" y="4" width="120" height="120" rx="28" fill="#1d4f9c"/><rect x="24" y="30" width="80" height="14" rx="7" fill="#fff"/><rect x="24" y="57" width="56" height="14" rx="7" fill="#ffc400"/><rect x="24" y="84" width="40" height="14" rx="7" fill="#fff"/><path d="M94 62C96 76 100 80 114 82C100 84 96 88 94 102C92 88 88 84 74 82C88 80 92 76 94 62Z" fill="#ffc400"/></svg>`;
const badge=(cls,s,w,txt)=>`<span class="badge ${cls}">${cls==='skip'?'':`<span class="b"><s style="width:${s}%"></s><em style="width:${w}%"></em></span>`}${txt}</span>`;
const card=(title,by,text,b,n,en)=>`<div class="card"><div class="t"><h3>${title}</h3>${b}</div><p>${by}${en?": ":"： "}${text}… <a>${en?"Read more":"阅读全文"} ⌄</a></p><div class="ops"><span class="up">▲ ${en?"Upvote":"赞同"} ${n[0]}</span><span>${n[1]} ${en?"comments":"条评论"}</span><span>★ ${en?"Save":"收藏"}</span><span>➦ ${en?"Share":"分享"}</span></div></div>`;
const NAV=en=>`<div class="nav"><b>知乎</b>${(en?["Following","For you","Hot","Columns"]:["关注","推荐","热榜","专栏"]).map((x,i)=>`<span${i==1?' class="on"':""}>${x}</span>`).join("")}<u></u></div>`;
const BAR=u=>`<div class="bar"><i></i><i></i><i></i><span>${u}</span></div>`;
const CARDS=[
 card("社区图书馆怎样让第一次来的人找到想看的书？","设计笔记","要提升社区图书馆的使用体验，可以从空间导览、志愿服务和数字化指引三个方面入手。首先，应在入口设置一张简洁明了的楼层图",badge("ai",72,28,"100% AI"),[344,41]),
 card("周末去图书馆做志愿者是什么体验？","读者小记","周六上午，我去社区图书馆帮忙整理一批刚到的书。门口的推车有一个轮子总往左偏，我们只好每次少搬一摞。到了二楼",badge("clear",0,6,"6% AI"),[560,12]),
 card("为什么小城市的独立书店越来越难开？","巷口书店","独立书店面临的挑战主要体现在三个层面：其一是租金成本持续上升，其二是线上渠道的价格优势，其三是阅读习惯的变化",badge("ai",58,28,"86% AI"),[4333,568]),
 card("有哪些读完会想立刻推荐给朋友的书？","沿路看看","上个月在火车上读完的那本，合上书的时候邻座大爷问我笑什么。它讲一个修钟表的人",badge("some",0,31,"31% AI"),[1674,95]),
 card("图书馆的座位应该预约吗？","一页","看情况。",badge("skip",0,0,"字数不足"),[28,5]),
];
const CARDS_EN=[
 card("How can a neighbourhood library help first-time visitors find a book?","Design Notes","Improving the library experience can be approached from three key perspectives: wayfinding, volunteer support, and digital guidance. First, a clear floor plan",badge("ai",72,28,"100% AI"),[344,41],1),
 card("What is it like to volunteer at a library on weekends?","A Reader's Diary","Saturday morning I helped shelve a new delivery. One wheel on the cart kept pulling left, so we carried one stack fewer each trip. Upstairs",badge("clear",0,6,"6% AI"),[560,12],1),
 card("Why are independent bookshops in small towns struggling?","Corner Bookshop","The challenges facing independent bookshops can be understood on three levels: rising rents, the price advantage of online channels, and changing",badge("ai",58,28,"86% AI"),[4333,568],1),
 card("Which books made you want to tell a friend right away?","Along the Way","I finished it on a train last month, and the man beside me asked what I was laughing at. It is about a clock repairer",badge("some",0,31,"31% AI"),[1674,95],1),
 card("Should library seats be bookable?","One Page","Depends.",badge("skip",0,0,"Too short"),[28,5],1),
];
const FEED=(n,en)=>`<div class="win">${BAR("zhihu.com")}${NAV(en)}<div class="feed">${(en?CARDS_EN:CARDS).slice(0,n).join("")}</div></div>`;
const ART=`<div class="win">${BAR("zhihu.com/question/…")}<div class="art"><h2>社区图书馆怎样让第一次来的人找到想看的书？</h2><div class="by"><i></i>设计笔记 ${badge("ai",72,28,"100% AI")}</div>
<p><mark class="s">要提升社区图书馆的使用体验，可以从空间导览、志愿服务和数字化指引三个方面入手。</mark><mark class="s">首先，应在入口设置一张简洁明了的楼层图，突出服务台、热门书区和无障碍通道。</mark><mark class="w">其次，可在周末安排志愿者轮值，为首次来馆的读者提供引导。</mark></p>
<p><mark class="w">此外，可以在书架两端加入统一的颜色标识，并在官网同步发布馆内分区信息。</mark><mark class="s">图书馆还应定期收集读者反馈，对容易走错的区域优先调整。</mark></p>
<p>我自己第一次去的时候，在二楼转了三圈才找到漫画。<mark class="s">通过逐步落实这些措施，既能降低新读者的学习成本，也能让志愿者把更多时间留给需要一对一帮助的人。</mark></p></div></div>`;
const BRAND=en=>`<div class="brand">${ICON}<div>${en?"ZhiHuman<small>人乎</small>":"人乎<small>ZhiHuman</small>"}</div></div>`;
const ART_EN=`<div class="win">${BAR("example.com/blog/first-visit")}<div class="art"><h2>How can a neighbourhood library help first-time visitors find a book?</h2><div class="by"><i></i>Design Notes · 4 min read</div>
<p><mark class="s">Improving the library experience can be approached from three key perspectives: wayfinding, volunteer support, and digital guidance.</mark> <mark class="s">First, a clear floor plan should be placed at the entrance, highlighting the service desk and popular sections.</mark> <mark class="w">Second, volunteers can be scheduled on weekends to guide new readers.</mark></p>
<p><mark class="w">Additionally, consistent colour labels can be added to the ends of each shelf.</mark> <mark class="s">The library should also collect feedback regularly and prioritise areas where visitors tend to get lost.</mark></p>
<p>My first time there, I circled the second floor three times before I found the comics. <mark class="s">By implementing these measures step by step, the library can lower the learning curve for newcomers.</mark></p></div></div>`;
