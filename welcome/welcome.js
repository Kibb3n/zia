// Zia's welcome tour (index.html)
(() => {
  const rows = (n, colors = ["#ececef", "#9d9da3", "#c9c9ce", "#7f7f86", "#b4b4ba"], extra = () => "") =>
    Array.from({ length: n }, (_, i) => `<div class="w-row ${extra(i)}"><span class="w-ico" style="--c:${colors[i % colors.length]}"></span><span class="w-line"></span>${i < 9 ? `<span class="w-key">${i + 1}</span>` : ""}</div>`).join("");

  // (an outlined icon, the address bar's magnifier and chat bubble, and the pointer, for the pictures)
  const line = (d) => `<svg class="ln" viewBox="0 0 24 24"><path d="${d}"/></svg>`;
  const SEARCH = "M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0M21 21l-6 -6";
  const CHAT = "M3 20l1.300 -3.900c-2.324 -3.437 -1.426 -7.872 2.100 -10.374c3.526 -2.501 8.590 -2.296 11.845 .480c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.700 1";
  const POINTER = `<svg class="cursor" viewBox="0 0 24 24"><path d="M5.2 3.6c-.7-.3-1.4.4-1.1 1.1l6.9 15.6c.3.8 1.5.7 1.7-.1l1.8-5.6c.1-.3.3-.5.6-.6l5.6-1.8c.8-.2.9-1.4.1-1.7z"/></svg>`;

  const WIRES = {
    intro: () => `<div class="stage intro"><div class="light"></div><div class="lockup"><div class="mark">Zia</div></div></div>`,
    whatsnew: () => `<div class="stage intro whatsnew"><div class="light"></div><div class="lockup"><div class="mark">Zia</div><div class="ver">${version}</div></div></div>`,
    star: () => `<div class="stage star"><div class="light"></div>
      <div class="btn2"><div class="l"><span class="si"><i class="spark" style="--a:0deg"></i><i class="spark" style="--a:45deg"></i><i class="spark" style="--a:90deg"></i><i class="spark" style="--a:135deg"></i><i class="spark" style="--a:180deg"></i><i class="spark" style="--a:225deg"></i><i class="spark" style="--a:270deg"></i><i class="spark" style="--a:315deg"></i><svg viewBox="0 0 24 24" class="o"><path d="M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245"/></svg><svg viewBox="0 0 24 24" class="f"><path d="M8.243 7.34l-6.38 .925l-.113 .023a1 1 0 0 0 -.44 1.684l4.622 4.499l-1.09 6.355l-.013 .11a1 1 0 0 0 1.464 .944l5.706 -3l5.693 3l.1 .046a1 1 0 0 0 1.352 -1.1l-1.091 -6.355l4.624 -4.5l.078 -.085a1 1 0 0 0 -.633 -1.62l-6.38 -.926l-2.852 -5.78a1 1 0 0 0 -1.794 0l-2.853 5.78z"/></svg></span><span class="word"><span class="a">Star</span><span class="b">Starred</span></span></div>
      <div class="n"><span class="roll"><span class="a">248</span><span class="b">249</span></span></div></div><svg class="cursor" viewBox="0 0 24 24"><path d="M5.2 3.6c-.7-.3-1.4.4-1.1 1.1l6.9 15.6c.3.8 1.5.7 1.7-.1l1.8-5.6c.1-.3.3-.5.6-.6l5.6-1.8c.8-.2.9-1.4.1-1.7z"/></svg></div>`,
    numbers: () => `<div class="stage seq numbers"><div class="w-sel"></div><div class="w-side">${rows(5)}</div>
      <div class="w-page"><div class="say"><kbd>⌘</kbd><kbd class="d">3</kbd></div></div></div>`,
    undo: () => `<div class="stage seq undo"><div class="w-sel"></div><div class="w-side">${rows(5).replace(/<span class="w-key">\d<\/span>/g, "")}</div>
      <div class="w-page"><div class="say"><kbd>⌘</kbd><kbd>Z</kbd> Reopened</div></div></div>`,
    split: () => `<div class="stage split"><div class="w-side">${rows(4).replace(/<span class="w-key">\d<\/span>/g, "")}</div><div class="w-page"></div>
      <div class="half l"></div><div class="half r"></div>
      <div class="zone l"><svg class="ci" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.75 7.75a2.5 2.5 0 0 1 2.5 -2.5h13.5a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1 -2.5 2.5h-13.5a2.5 2.5 0 0 1 -2.5 -2.5z"/><path d="M12 5.25v13.5"/></svg><b>Add left split</b></div><div class="zone r"><svg class="ci" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.75 7.75a2.5 2.5 0 0 1 2.5 -2.5h13.5a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1 -2.5 2.5h-13.5a2.5 2.5 0 0 1 -2.5 -2.5z"/><path d="M12 5.25v13.5"/></svg><b>Add right split</b></div>
      <div class="ghost2"><i></i><u></u></div><svg class="cursor" viewBox="0 0 24 24"><path d="M5.2 3.6c-.7-.3-1.4.4-1.1 1.1l6.9 15.6c.3.8 1.5.7 1.7-.1l1.8-5.6c.1-.3.3-.5.6-.6l5.6-1.8c.8-.2.9-1.4.1-1.7z"/></svg></div>`,
    color: () => `<div class="stage color"><div class="w-side">${rows(4).replace(/<span class="w-key">\d<\/span>/g, "")}</div>
      <div class="body"></div><div class="bar"><span class="url"></span></div><div class="head"></div></div>`,
    folders: () => `<div class="stage folders"><div class="w-page"></div><div class="box"><div class="fhead"><span class="fico"></span>Self Hosting</div><div class="kids">${rows(3, ["#c9c9ce", "#9d9da3", "#ececef"]).replace(/<span class="w-key">\d<\/span>/g, "")}</div></div>
      <div class="w-side after">${rows(2, ["#9d9da3", "#c9c9ce"]).replace(/<span class="w-key">\d<\/span>/g, "")}</div></div>`,
    music: () => `<div class="stage music"><div class="glow"></div><div class="card"></div><div class="art"></div><div class="t1"></div><div class="t2"></div><div class="track"></div><div class="bars"><i></i><i></i><i></i></div></div>`,
    glance: () => `<div class="stage glance"><div class="w-side">${rows(4).replace(/<span class="w-key">\d<\/span>/g, "")}</div><div class="w-page"></div><div class="link"></div><div class="peek"></div></div>`,
    pip: () => `<div class="stage pip"><div class="w-side">${rows(4).replace(/<span class="w-key">\d<\/span>/g, "")}</div><div class="w-page"></div><div class="player"></div></div>`,
    cards: () => `<div class="stage cards"><div class="w-side">${rows(5).replace(/<span class="w-key">\d<\/span>/g, "")}</div><svg class="cursor" viewBox="0 0 24 24"><path d="M5.2 3.6c-.7-.3-1.4.4-1.1 1.1l6.9 15.6c.3.8 1.5.7 1.7-.1l1.8-5.6c.1-.3.3-.5.6-.6l5.6-1.8c.8-.2.9-1.4.1-1.7z"/></svg>
      <div class="hc"><div class="t"></div><div class="u"></div><div class="a"><i><svg class="ci" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(12 12) scale(1.0645) translate(-12.250 -11.750)" stroke-width="1.4091"><path d="M15 4.5l-4 4l-4 1.5l-1.5 1.5l7 7l1.5 -1.5l1.5 -4l4 -4"/><path d="M9 15l-4.5 4.5"/><path d="M14.5 4l5.5 5.5"/></g></svg></i><i><svg class="ci" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.75 7.75a2.5 2.5 0 0 1 2.5 -2.5h13.5a2.5 2.5 0 0 1 2.5 2.5v8.5a2.5 2.5 0 0 1 -2.5 2.5h-13.5a2.5 2.5 0 0 1 -2.5 -2.5z"/><path d="M12 5.25v13.5"/></svg></i><i><svg class="ci" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><g transform="translate(12 12) scale(0.8871) translate(-12.320 -12.060)" stroke-width="1.6909"><path d="M15 7l-6.5 6.5a1.5 1.5 0 0 0 3 3l6.5 -6.5a3 3 0 0 0 -6 -6l-6.5 6.5a4.5 4.5 0 0 0 9 9l6.5 -6.5"/></g></svg></i></div></div></div>`,
    address: () => `<div class="stage address"><div class="w-side">${rows(4).replace(/<span class="w-key">\d<\/span>/g, "")}</div><div class="w-page"></div>
      <div class="pop">${["#5ab9f5", "#ececef", "#9d9da3", "#c9c9ce"].map((c, i) => `<div class="r ${i === 0 ? "sel" : ""}"><i style="--c:${c}"></i><u style="width:${[26, 20, 24, 16][i]}cqw"></u></div>`).join("")}</div>
      <div class="bar"><span class="q"></span><span class="caret"></span></div></div>`,
    multiview: () => `<div class="stage multiview"><div class="w-side">${rows(4).replace(/<span class="w-key">\d<\/span>/g, "")}</div>
      <div class="w-page"><div class="v" style="--c:#2c3542"></div><div class="v" style="--c:#35353a"></div><div class="v" style="--c:#2b2b30"></div><div class="v" style="--c:#3a3a40"></div></div></div>`,
    pdf: () => `<div class="stage pdf"><div class="w-side">${rows(4).replace(/<span class="w-key">\d<\/span>/g, "")}</div>
      <div class="pv"><div class="tb"><i></i><i></i><i></i><i></i></div><div class="body"><div class="thumbs"><i class="on"></i><i></i><i></i></div><div class="sheet"><div class="lines"><b></b><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div></div></div></div></div>`,
    icons: () => `<div class="stage icons"><div class="folders"><div class="fr" data-icon="briefcase"><span class="fi"><span class="ti old"><svg viewBox="0 0 24 24"><path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"/></svg></span><span class="ti new"><svg viewBox="0 0 24 24"><path d="M3 9a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -9"/><path d="M8 7v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2"/><path d="M12 12l0 .01"/><path d="M3 13a20 20 0 0 0 18 0"/></svg></span></span><span class="nm">Work</span></div><div class="fr" data-icon="plane"><span class="fi"><span class="ti old"><svg viewBox="0 0 24 24"><path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"/></svg></span><span class="ti new"><svg viewBox="0 0 24 24"><path d="M16 10h4a2 2 0 0 1 0 4h-4l-4 7h-3l2 -7h-4l-2 2h-3l2 -4l-2 -4h3l2 2h4l-2 -7h3l4 7"/></svg></span></span><span class="nm">Travel</span></div><div class="fr" data-icon="music"><span class="fi"><span class="ti old"><svg viewBox="0 0 24 24"><path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"/></svg></span><span class="ti new"><svg viewBox="0 0 24 24"><path d="M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M9 17v-13h10v13"/><path d="M9 8h10"/></svg></span></span><span class="nm">Music</span></div><div class="fr" data-icon="wallet"><span class="fi"><span class="ti old"><svg viewBox="0 0 24 24"><path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"/></svg></span><span class="ti new"><svg viewBox="0 0 24 24"><path d="M17 8v-3a1 1 0 0 0 -1 -1h-10a2 2 0 0 0 0 4h12a1 1 0 0 1 1 1v3m0 4v3a1 1 0 0 1 -1 1h-12a2 2 0 0 1 -2 -2v-12"/><path d="M20 12v4h-4a2 2 0 0 1 0 -4h4"/></svg></span></span><span class="nm">Finance</span></div></div><div class="search"><span class="q"></span><span class="caret"></span></div><div class="ig"><i data-icon="home"><span class="ti"><svg viewBox="0 0 24 24"><path d="M5 12l-2 0l9 -9l9 9l-2 0"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-7"/><path d="M9 21v-6a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v6"/></svg></span></i><i data-icon="briefcase"><span class="ti"><svg viewBox="0 0 24 24"><path d="M3 9a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -9"/><path d="M8 7v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2"/><path d="M12 12l0 .01"/><path d="M3 13a20 20 0 0 0 18 0"/></svg></span></i><i data-icon="code"><span class="ti"><svg viewBox="0 0 24 24"><path d="M7 8l-4 4l4 4"/><path d="M17 8l4 4l-4 4"/><path d="M14 4l-4 16"/></svg></span></i><i data-icon="camera"><span class="ti"><svg viewBox="0 0 24 24"><path d="M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2"/><path d="M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/></svg></span></i><i data-icon="plane"><span class="ti"><svg viewBox="0 0 24 24"><path d="M16 10h4a2 2 0 0 1 0 4h-4l-4 7h-3l2 -7h-4l-2 2h-3l2 -4l-2 -4h3l2 2h4l-2 -7h3l4 7"/></svg></span></i><i data-icon="book"><span class="ti"><svg viewBox="0 0 24 24"><path d="M3 19a9 9 0 0 1 9 0a9 9 0 0 1 9 0"/><path d="M3 6a9 9 0 0 1 9 0a9 9 0 0 1 9 0"/><path d="M3 6l0 13"/><path d="M12 6l0 13"/><path d="M21 6l0 13"/></svg></span></i><i data-icon="shopping-cart"><span class="ti"><svg viewBox="0 0 24 24"><path d="M4 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M15 19a2 2 0 1 0 4 0a2 2 0 1 0 -4 0"/><path d="M17 17h-11v-14h-2"/><path d="M6 5l14 1l-1 7h-13"/></svg></span></i><i data-icon="heart"><span class="ti"><svg viewBox="0 0 24 24"><path d="M19.5 12.572l-7.5 7.428l-7.5 -7.428a5 5 0 1 1 7.5 -6.566a5 5 0 1 1 7.5 6.572"/></svg></span></i><i data-icon="music"><span class="ti"><svg viewBox="0 0 24 24"><path d="M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M9 17v-13h10v13"/><path d="M9 8h10"/></svg></span></i><i data-icon="star"><span class="ti"><svg viewBox="0 0 24 24"><path d="M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245"/></svg></span></i><i data-icon="cloud"><span class="ti"><svg viewBox="0 0 24 24"><path d="M6.657 18c-2.572 0 -4.657 -2.007 -4.657 -4.483c0 -2.475 2.085 -4.482 4.657 -4.482c.393 -1.762 1.794 -3.2 3.675 -3.773c1.88 -.572 3.956 -.193 5.444 1c1.488 1.19 2.162 3.007 1.77 4.769h.99c1.913 0 3.464 1.56 3.464 3.486c0 1.927 -1.551 3.487 -3.465 3.487h-11.878"/></svg></span></i><i data-icon="device-gamepad-2"><span class="ti"><svg viewBox="0 0 24 24"><path d="M12 5h3.5a5 5 0 0 1 0 10h-5.5l-4.015 4.227a2.3 2.3 0 0 1 -3.923 -2.035l1.634 -8.173a5 5 0 0 1 4.904 -4.019h3.4"/><path d="M14 15l4.07 4.284a2.3 2.3 0 0 0 3.925 -2.023l-1.6 -8.232"/><path d="M8 9v2"/><path d="M7 10h2"/><path d="M14 10h2"/></svg></span></i><i data-icon="palette"><span class="ti"><svg viewBox="0 0 24 24"><path d="M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25"/><path d="M7.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/><path d="M11.5 7.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/><path d="M15.5 10.5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/></svg></span></i><i data-icon="wallet"><span class="ti"><svg viewBox="0 0 24 24"><path d="M17 8v-3a1 1 0 0 0 -1 -1h-10a2 2 0 0 0 0 4h12a1 1 0 0 1 1 1v3m0 4v3a1 1 0 0 1 -1 1h-12a2 2 0 0 1 -2 -2v-12"/><path d="M20 12v4h-4a2 2 0 0 1 0 -4h4"/></svg></span></i><i data-icon="chart-bar"><span class="ti"><svg viewBox="0 0 24 24"><path d="M3 13a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -6"/><path d="M15 9a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -10"/><path d="M9 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -14"/><path d="M4 20h14"/></svg></span></i><i data-icon="coffee"><span class="ti"><svg viewBox="0 0 24 24"><path d="M3 14c.83 .642 2.077 1.017 3.5 1c1.423 .017 2.67 -.358 3.5 -1c.83 -.642 2.077 -1.017 3.5 -1c1.423 -.017 2.67 .358 3.5 1"/><path d="M8 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2"/><path d="M12 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2"/><path d="M3 10h14v5a6 6 0 0 1 -6 6h-2a6 6 0 0 1 -6 -6v-5"/><path d="M16.746 16.726a3 3 0 1 0 .252 -5.555"/></svg></span></i><i data-icon="map-pin"><span class="ti"><svg viewBox="0 0 24 24"><path d="M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0"/><path d="M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0"/></svg></span></i><i data-icon="school"><span class="ti"><svg viewBox="0 0 24 24"><path d="M22 9l-10 -4l-10 4l10 4l10 -4v6"/><path d="M6 10.6v5.4a6 3 0 0 0 12 0v-5.4"/></svg></span></i></div></div>`,
    // 2.83: a glass folder fills a sheet at a time, opens, closes, empties
    glassfolder: () => `<div class="stage glassfolder"><div class="light"></div>
      <div class="gf-tab t1"></div><div class="gf-tab t2"></div><div class="gf-tab t3"></div>
      <div class="gf"><div class="gf-back"></div><div class="sheet s3"></div><div class="sheet s2"></div><div class="sheet s1"></div><div class="gf-front"></div></div>
      <div class="gf-name">Work</div></div>`,
    tabpeek: () => `<div class="stage tabpeek"><div class="w-side">${rows(5, ["#ececef", "#5ab9f5", "#c9c9ce", "#7f7f86", "#b4b4ba"], (i) => (i === 1 ? "sel" : "")).replace(/<span class="w-key">\d<\/span>/g, "")}</div>
      <div class="tp-clip"><div class="tp"></div></div>
      <div class="w-page"><div class="link"></div></div><div class="peek"></div></div>`,
    panels: () => `<div class="stage panels"><div class="w-side">${rows(5).replace(/<span class="w-key">\d<\/span>/g, "")}</div>
      <div class="bm"><div class="in"><div class="bt"></div>${Array.from({ length: 6 }, (_, i) => `<div class="br${i === 2 ? " sub" : ""}"><i></i><u style="width:${[11, 8, 9, 12, 7, 10][i]}cqw"></u></div>`).join("")}</div></div>
      <div class="pp"></div></div>`,
    // 2.123: the AI sidebar: it slides in beside the page, a question goes
    // off and its answer comes in line by line
    chat: () => `<div class="stage chat"><div class="w-side">${rows(5).replace(/<span class="w-key">\d<\/span>/g, "")}</div>
      <div class="pp"></div><div class="keys"><kbd>⌘</kbd><kbd>E</kbd></div>
      <div class="ai"><div class="in"><div class="ask"><u></u></div><div class="ans"><svg viewBox="0 0 24 24"><path d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5c-4.6.6 -6.9 2.9 -7.5 7.5c-.6 -4.6 -2.9 -6.9 -7.5 -7.5c4.6 -.6 6.9 -2.9 7.5 -7.5"/></svg><u></u><u></u><u></u><u></u></div>
      <div class="box"><u class="q"></u><i class="go"></i></div></div></div></div>`,
    // 2.133: what came between 2.123 and 2.133
    // an easel: a box, an arrow, a ring and a scribble drawn one after the other
    easel: () => `<div class="stage nu easel"><i class="dots"></i>
      <svg class="ink" viewBox="0 0 100 62.5"><path pathLength="1" d="M15 17.4c8-.7 17-.5 26 .1c.7 5.600.5 10.500 0 15.600c-9 .7-17.500.5-26-.1c-.5-5-.5-10.500 0-15.600z"/><path pathLength="1" d="M43.500 25.500c6-3.500 11-3 16.500.8"/><path pathLength="1" d="M56.600 23.300l3.700 3.200l-4.800 1"/><path pathLength="1" d="M74 17.500c8 0 12.500 4 12.300 8.500c-.2 5-6 8.300-12.800 8c-7-.3-12-4-11.700-8.800c.3-4.600 5.700-7.900 12.900-7.700"/><path pathLength="1" d="M30 47c3-5 6-7 6.500-5c.6 2.400-3.500 6-1.500 6.600c2.300.7 5-6.600 7.500-5.600c2 .9-1.500 4.800.6 5.300c2 .5 3.700-3.800 5.900-3c1.700.7.200 2.700 2 3.100c1.600.3 3-1.700 5-1.900"/></svg>
      <span class="hand a">Ideas</span><span class="hand b">Trip</span>
      <div class="tools">${["M5 3l5 16l2.500-6.500l6.500-2.500z", "M4 5h16v14h-16z", "M12 4a8 8 0 1 0 .01 0", "M5 19l14-14M11 5h8v8", "M4 20l1-4l11-11l3 3l-11 11z", "M5 5h14M12 5v14"].map((d, i) => `<i class="t${i}">${line(d)}</i>`).join("")}</div>${POINTER}</div>`,
    // a to-do being ticked on a sticky note, and an arrow following its box
    easelkit: () => `<div class="stage nu easelkit"><i class="dots"></i>
      <div class="note"><b>Weekend</b><p><i>${line("M5 12l5 5l10 -10")}</i>Book train</p><p><i>${line("M5 12l5 5l10 -10")}</i>Pack bags</p><p><i></i>Call Sam</p></div>
      <svg class="ink" viewBox="0 0 100 62.5"><path class="join" d="M43 29C49 29 50 17 57 17"/><path class="tip" d="M54.500 14.800L57.300 17L54.500 19.200"/></svg>
      <div class="box">Plan</div>${POINTER}</div>`,
    // Zen's screenshot tool: an area picked, Easel pressed, and the shot lands on one
    easelshot: () => `<div class="stage nu easelshot"><div class="site"><i class="h"></i><i class="pic"></i><i class="l"></i><i class="l s"></i></div><div class="dim"></div>
      <div class="board"><i class="dots"></i></div><div class="shot"><i class="pic"></i><i class="l"></i><span class="live"><i></i>Live</span></div><div class="area"></div>
      <div class="tool"><span>Copy</span><span>Download</span><span class="to">Easel</span></div>${POINTER}</div>`,
    // the short list: the pick moves down it, and the buttons under it change with what's picked
    shortlist: () => `<div class="stage nu shortlist"><div class="cmd"><div class="typed">jazz<i class="caret"></i></div><i class="pick"></i>
      ${[["search", "jazz", "— Search"], ["tab", "Jazz FM", ""], ["tab", "A short history of jazz", ""], ["chat", "jazz", "— Chat"]].map(([k, t, w]) => `<div class="r">${k === "tab" ? `<i class="fav"></i>` : line(k === "chat" ? CHAT : SEARCH)}<span>${t}</span><em>${w}</em></div>`).join("")}
      <div class="footer"><div class="set a"><span>${line("M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11")}Top result</span><span>${line("M21 12a9 9 0 1 0 -9 9M3.600 9h16.800M3.600 15h7.900M11.500 3a17 17 0 0 0 0 18M12.500 3a17 17 0 0 1 2.600 8.600M15 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0")}This site</span><span>${line("M2 8a4 4 0 0 1 4 -4h12a4 4 0 0 1 4 4v8a4 4 0 0 1 -4 4h-12a4 4 0 0 1 -4 -4v-8M10 9l5 3l-5 3l0 -6")}YouTube</span></div>
      <div class="set b"><span>${line("M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12M12 4l0 16")}Open beside</span><span>${line("M9 15l6 -6M11 6l.5 -.5a5 5 0 0 1 7 7l-.5 .5M13 18l-.4 .5a5 5 0 0 1 -7.100 0a5 5 0 0 1 0 -7l.5 -.5")}Copy link</span></div>
      <div class="ret"><span class="w"><span class="a">Search</span><span class="b">Open</span></span>⏎</div></div></div></div>`,
    // suggestions coming in as it's typed (suggestLoop)
    suggest: () => `<div class="stage nu suggest"><div class="cmd"><div class="typed"><span class="q"></span><i class="caret"></i></div>
      ${["", "", "", ""].map((t, i) => `<div class="r${i ? "" : " sel"}">${line(SEARCH)}<span class="w"></span>${i ? "" : `<em class="k">⇧⌘⏎</em>`}</div>`).join("")}</div></div>`,
    // nothing typed: the tab before is first, and Return goes back to it
    wherewas: () => `<div class="stage nu wherewas"><div class="w-sel"></div><div class="w-side">${rows(5, ["#5ab9f5", "#e9c46a", "#c9c9ce", "#7f7f86", "#55555c"]).replace(/<span class="w-key">\d<\/span>/g, "")}</div><div class="w-page"></div>
      <div class="cmd"><div class="typed"><i class="caret"></i></div>${[["#e9c46a", 22, "Switch to tab"], ["#5ab9f5", 17, "Switch to tab"], ["#9d9da3", 25, ""], ["#c9c9ce", 14, ""]].map(([c, w, t], i) => `<div class="r${i ? "" : " sel"}"><i class="fav" style="--c:${c}"></i><u style="width:${w}cqw"></u><em>${t}</em></div>`).join("")}</div>
      <div class="press"><kbd>⏎</kbd></div></div>`,
    // a chat in a tab of its own, on the space's colours: asked, searched, answered with its sources
    fullchat: () => `<div class="stage nu fullchat"><div class="sky"></div><div class="ask">Why is the sea salty?</div>
      <div class="step">${line(SEARCH)}<span>Searching the web</span></div>
      <div class="ans"><u></u><u></u><u></u><u></u><b class="s1">1</b><b class="s2">2</b></div>
      <div class="box"><span class="ph">Ask anything</span><span class="web">${line("M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M3.600 9h16.800M3.600 15h16.800M11.500 3a17 17 0 0 0 0 18M12.500 3a17 17 0 0 1 0 18")}Web</span><i class="go"></i></div></div>`,
    // the Library's Chats: its icon types as it's clicked, and the oldest chats go
    chats: () => `<div class="stage nu chats"><div class="lib"><div class="secs"><i>${line("M12 8l0 4l2 2M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0")}</i><i>${line("M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2M7 11l5 5l5 -5M12 4l0 12")}</i><i>${line("M3.300 9.900C5.400 6.600 9 3.300 10.500 4.500c2 1.500-5.400 8.300-4 9.800c1.500 1.600 7.500-7.400 9.400-5.900c1.800 1.400-4.600 7.500-3.300 9c1.400 1.400 4.800-3.600 6.500-2.500c1.200.7-.2 2.500.5 3.100")}</i><i class="on">${line(CHAT)}<b></b><b></b><b></b></i></div>
      <div class="list"><div class="find">${line(SEARCH)}<span>Search chats</span></div><h6>Today</h6><p>Why is the sea salty?</p><p>Dinner without chicken</p><h6>Yesterday</h6><p>Trains to York</p><div class="old"><h6>Last week</h6><p>Fixing a squeaky door</p></div></div></div></div>`,
    // something said, and Memory saying what it kept
    memory: () => `<div class="stage nu memory"><div class="ask">I live in Leeds, and I'm vegetarian</div><div class="ans"><u></u><u></u></div>
      <div class="kept"><svg class="ln" viewBox="0 0 24 24"><g transform="scale(1.5)"><path d="M10.330 8.670a2.330 2.330 0 0 0 -2.330 2.330v.670a2.330 2.330 0 0 0 4.670 0v-1.200M5.670 8.670a2.330 2.330 0 0 1 2.330 2.330v.670a2.330 2.330 0 0 1 -4.670 0v-1.200M11.670 10.670a2.330 2.330 0 0 0 0 -4.670h-.330M12.670 6.200v-1.870a2.330 2.330 0 0 0 -4.670 0M4.330 10.670a2.330 2.330 0 0 1 0 -4.670h.330M3.330 6.200v-1.870a2.330 2.330 0 0 1 4.670 0v6.670"/></g></svg><span>Memory updated: “I live in Leeds”</span><b>Undo</b></div></div>`,
    // how you got to the page, a step at a time, then its products read one by one
    trail: () => `<div class="stage nu trail"><div class="way"><span class="c1">${line(SEARCH)}desk lamp</span><i class="j1"></i><span class="c2"><i class="fav"></i>Ten best lamps</span><i class="j2"></i><span class="c3"><i class="fav"></i>Lamp shop</span></div>
      <div class="shop">${[["£24", 9], ["£18", 12], ["£41", 8]].map(([p, w], i) => `<div class="p p${i}"><i></i><u style="width:${w}cqw"></u><b>${p}</b></div>`).join("")}</div>
      <div class="ai"><div class="q">Cheapest one here?</div><u></u><u></u><div class="box"></div></div></div>`,
    // two fingers on the trackpad, and the player going with them, then tucked
    pipfingers: () => `<div class="stage nu pipfingers"><div class="desk"></div><div class="vid"></div><div class="pad"><i></i><i></i></div></div>`,
    // a window minimised: its video slides in from the side, and goes back as the window returns
    pipauto: () => `<div class="stage nu pipauto"><div class="desk"></div><div class="win"><i class="bar"></i><i class="film"></i><i class="l"></i><i class="l s"></i></div><div class="dock"><i></i><i></i><i class="z"></i><i></i></div><div class="vid"></div></div>`,
    // compact mode: the key held, the sidebar out over the page, and gone as it's let go
    peek: () => `<div class="stage nu peekside"><div class="pg"><i class="h"></i><i class="pic"></i><i class="l"></i><i class="l s"></i></div><div class="out"><div class="w-side">${rows(5).replace(/<span class="w-key">\d<\/span>/g, "")}</div></div><div class="press"><kbd>⌘</kbd></div></div>`,
    // Zia's settings, narrowed as it's typed
    findset: () => `<div class="stage nu findset"><div class="panel"><div class="find">${line(SEARCH)}<span class="ph">Search settings</span><span class="q">glance</span></div>
      ${[["Tab numbers", 0], ["Glance thumbnails", 1], ["Hover cards", 0], ["Springy folders", 0], ["See-through pop-up", 0]].map(([t, hit]) => `<div class="set${hit ? " hit" : ""}"><span>${t}</span><i></i></div>`).join("")}</div></div>`,
    // a note in the corner, and the site panel's extensions folding away
    little: () => `<div class="stage nu little"><div class="pg"></div><div class="toast"><svg class="ln" viewBox="0 0 24 24"><path d="M9 15l6 -6M11 6l.5 -.5a5 5 0 0 1 7 7l-.5 .5M13 18l-.4 .5a5 5 0 0 1 -7.100 0a5 5 0 0 1 0 -7l.5 -.5"/></svg><span>Copied current URL</span><svg class="ln x" viewBox="0 0 24 24"><path d="M18 6l-12 12M6 6l12 12"/></svg></div>
      <div class="panel"><div class="tops">${["M12 6v13M3 6c3-2 6-2 9 0c3-2 6-2 9 0v13c-3-2-6-2-9 0c-3-2-6-2-9 0z", "M9 15l6 -6M11 6l.5 -.5a5 5 0 0 1 7 7l-.5 .5M13 18l-.4 .5a5 5 0 0 1 -7.100 0a5 5 0 0 1 0 -7l.5 -.5", "M5 8h2l2-3h6l2 3h2a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-14a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2M9 13a3 3 0 1 0 6 0a3 3 0 1 0-6 0"].map((d) => `<i>${line(d)}</i>`).join("")}</div>
      <div class="ext"><span>Extensions</span>${line("M6 9l6 6l6 -6")}</div><div class="exts"><i style="--c:#e5484d"></i><i style="--c:#5ab9f5"></i><i style="--c:#e9c46a"></i><i style="--c:#53b97c"></i></div><div class="rest"><u></u><u></u></div></div></div>`,
    // 2.94: essentials as glass, one pressed, its light following the pointer
    liquid: () => `<div class="stage liquid"><div class="sky"></div><div class="tiles">${["#ea4335", "#53fc18", "#9146ff", "#25d366", "#ececef", "#5865f2"].map((c, i) => `<i style="--c:${c}">${i === 1 ? "<b></b>" : ""}</i>`).join("")}</div><svg class="cursor" viewBox="0 0 24 24"><path d="M5.2 3.6c-.7-.3-1.4.4-1.1 1.1l6.9 15.6c.3.8 1.5.7 1.7-.1l1.8-5.6c.1-.3.3-.5.6-.6l5.6-1.8c.8-.2.9-1.4.1-1.7z"/></svg></div>`,
    // 2.94: a photo saved, the Library button glowing while the AI thinks,
    // then the rename card with its new name
    // 2.94: a photo saved with a meaningless name: the page's address flows
    // into it, a light reads the picture, and its new name writes itself in
    rename: () => `<div class="stage rename"><div class="light"></div>
      <div class="ctx">pexels.com/photo/<b>black-dog-on-road</b></div>
      <div class="file"><svg class="pic" viewBox="0 0 24 24"><path d="M15 8h.01"/><path d="M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12"/><path d="M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5"/><path d="M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3"/></svg><i class="scan"></i></div><svg class="spark" viewBox="0 0 24 24"><path d="M12 2.5c.6 4.6 2.9 6.9 7.5 7.5c-4.6.6 -6.9 2.9 -7.5 7.5c-.6 -4.6 -2.9 -6.9 -7.5 -7.5c4.6 -.6 6.9 -2.9 7.5 -7.5z"/><path d="M19 15.5c.25 1.9 1.2 2.85 3.1 3.1c-1.9.25 -2.85 1.2 -3.1 3.1c-.25 -1.9 -1.2 -2.85 -3.1 -3.1c1.9 -.25 2.85 -1.2 3.1 -3.1z"/></svg>
      <div class="name"><span class="old">pexels-optical-chemist-3408744.jpg</span><span class="new">black-dog-on-road.jpg</span></div>
      <div class="undo"><svg viewBox="0 0 24 24"><path d="M9 14l-4 -4l4 -4"/><path d="M5 10h11a4 4 0 1 1 0 8h-1"/></svg>Undo</div></div>`,
    // 2.95: a saved file flies to the Library as a row, as in Dia
    flight: () => `<div class="stage flight"><div class="fside"><i class="frow"></i><i class="frow"></i><i class="frow s"></i><div class="lib"><svg viewBox="0 0 24 24"><path d="M5 4h4v16h-4z"/><path d="M9 4h4v16h-4z"/><path d="M14.5 5.5l3.6 -1l4.2 15.5l-3.6 1z"/></svg></div></div>
      <div class="fpage"><i class="pic"></i><i class="l"></i><i class="l s"></i><div class="save">Save image</div></div>
      <div class="dim"></div><div class="glow"></div>
      <div class="row"><svg class="ico" viewBox="0 0 24 24"><path d="M15 8h.01"/><path d="M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12"/><path d="M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5"/><path d="M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3"/></svg>black-dog-on-road.jpg</div>
      <svg class="cursor" viewBox="0 0 24 24"><path d="M5.2 3.6c-.7-.3-1.4.4-1.1 1.1l6.9 15.6c.3.8 1.5.7 1.7-.1l1.8-5.6c.1-.3.3-.5.6-.6l5.6-1.8c.8-.2.9-1.4.1-1.7z"/></svg></div>`,
    // 2.102: Ultra, its effects together: the essential's colours drifting,
    // a thinking orb on a loading tab, the music card's glow, the metal loading
    // line, and the word itself in metal
    ultra: () => `<div class="stage ultra"><div class="uside"><div class="uess"><i class="ring"></i><i class="in"></i><i class="ic"></i></div><div class="uess plain"><i class="in"></i><i class="ic"></i></div>
      <div class="urow on"><i class="orb"></i><i class="ln"></i></div><div class="urow"><i class="ico"></i><i class="ln"></i></div><div class="urow"><i class="ico"></i><i class="ln s"></i></div>
      <div class="ucard"><i class="uglow"></i><i class="uart"></i><i class="ut1"></i><i class="ut2"></i></div></div>
      <div class="ubar"><i class="uurl"></i></div><div class="upage"><div class="mark">Ultra</div></div></div>`,
    ink: () => `<div class="stage ink"><div class="bar"><svg viewBox="0 0 24 24"><path d="M4 6a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z"/><path d="M9 4v16"/></svg><svg viewBox="0 0 24 24"><path d="M15 6l-6 6l6 6"/></svg><svg viewBox="0 0 24 24" class="off"><path d="M9 6l6 6l-6 6"/></svg><svg viewBox="0 0 24 24"><path d="M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4"/><path d="M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"/></svg>
      <span class="url"><b>journal.page</b> / Morning pages</span></div>
      <div class="body"><i class="h"></i><i class="l"></i><i class="l"></i><i class="l s"></i></div></div>`,
  };

  const FEATURES = {
    intro: { v: WIRES.intro, t: "Welcome to Zia", d: "Dia's look, rebuilt for Zen, plus things neither of them do: tabs you reach by number, a toolbar in each site's colours, four streams in one tab, and a player for whatever's playing." },
    whatsnew: { v: WIRES.whatsnew, t: "What's new in Zia ${version}", d: "You're up to date. Here's what changed since you last looked." },
    star: { v: WIRES.star, t: "Enjoying Zia?", d: "I don't ask for tips or money. If Zia has earned a place in your browser, a star on GitHub is all I'd ask for. It helps other people find it.", gh: true },
    numbers: { v: WIRES.numbers, t: "Numbered tabs", d: "Hold <kbd>⌘</kbd> and every tab shows its number. Type it and let go. Past nine, keep typing: 1 then 2 is tab twelve." },
    undo: { v: WIRES.undo, t: "<kbd>⌘</kbd><kbd>Z</kbd> to undo a close", d: "Works on folders and splits too. They come back where they were, for ten seconds after you close them." },
    split: { v: WIRES.split, t: "Drop cards for splits", d: "Drag a tab over the page and cards show exactly where it'll land. Keep a split you use a lot as a single essential." },
    color: { v: WIRES.color, t: "A toolbar that matches the page", d: "It takes the colour at the top of each site, and its text and buttons take a touch of that colour too." },
    folders: { v: WIRES.folders, t: "Folders", d: "Give one a colour or an icon. Hover a closed folder to see what's in it." },
    cards: { v: WIRES.cards, t: "Hover cards", d: "Title, address, and a row of shortcuts: pin, split, copy the link." },
    music: { v: WIRES.music, t: "Now playing", d: "Whatever's making sound gets a small player, lit by its artwork." },
    address: { v: WIRES.address, t: "The address bar", d: "Fewer, clearer results. Keep it at the top of the window or move it to the bottom." },
    multiview: { v: WIRES.multiview, t: "Multiview", d: "Up to four videos or streams, side by side in one tab." },
    pip: { v: WIRES.pip, t: "Picture-in-picture", d: "Throw the player off the edge of the screen. It waits there until you pull it back." },
    pdf: { v: WIRES.pdf, t: "PDFs", d: "A quieter toolbar and a page sidebar that fit with the rest of Zia." },
    glassfolder: { v: WIRES.glassfolder, t: "Glass folders", d: "A folder without an icon of its own is glass, in its colour, with a sheet for each tab inside, up to three. Give one a colour or an icon, and hover a closed one to see what's in it." },
    tabpeek: { v: WIRES.tabpeek, t: "A glance, kept in its tab", d: "Glance at a link and a small picture of the page tucks into the tab, as in Dia. Close the glance and it sinks back in." },
    panels: { v: WIRES.panels, t: "Bookmarks and History, beside your tabs", d: "<kbd>⌘</kbd><kbd>B</kbd> and <kbd>⌘</kbd><kbd>⇧</kbd><kbd>H</kbd> slide in as a second sidebar, matched to your tabs row for row." },
    ink: { v: WIRES.ink, t: "The site's own ink", d: "The toolbar's text and buttons take a touch of each site's colour: a soft brown on a cream page, a soft grey on a white one." },
    liquid: { v: WIRES.liquid, t: "Liquid glass", d: "Essentials, cards and buttons are glass now: lit along their top and bottom edges, with a fine dark line down their sides. Press one and it lights up under your finger." },
    chat: { v: WIRES.chat, t: "Chat with the page", d: "Press <kbd>⌘</kbd><kbd>E</kbd> and an AI sidebar opens beside it: ask, summarize, or drag in tabs and files. Use Gemini, Claude, ChatGPT or a model on your own computer. It walks you through choosing one the first time." },
    // 2.133
    easel: { v: WIRES.easel, t: "Easels", d: "A whiteboard in a tab, in your space's colour. Press the squiggle under your pinned tabs, then draw, write, and drop in pictures and links. Find one again in the Library or the address bar." },
    easelkit: { v: WIRES.easelkit, t: "Easels that keep up", d: "Sticky notes, lists you can tick, and arrows that hold on to what they point at. Pick several things to align, group or rotate them, choose a theme, and press <kbd>?</kbd> for every shortcut." },
    easelshot: { v: WIRES.easelshot, t: "Screenshots, straight to an easel", d: "Zen's screenshot tool has an Easel button beside Copy and Download. A shot of a website can even be shown live there. It asks you first." },
    shortlist: { v: WIRES.shortlist, t: "A shorter address bar list", d: "Up to six plain rows, and under them buttons for what you're doing: go to the top result, ask about this site, or open a page beside this one. Want more? Turn on Longer pop-up list in settings." },
    suggest: { v: WIRES.suggest, t: "Suggestions as you type", d: "They come from your own search engine, which is sent what you type, though never from a private window. Search suggestions in settings turns them off. <span class='ks'><kbd>⇧</kbd><kbd>⌘</kbd><kbd>⏎</kbd></span> searches for your words, whatever's picked." },
    wherewas: { v: WIRES.wherewas, t: "Back to where you were", d: "Open the address bar and type nothing: the tabs you used last come first, from any space, then pages you've been to. In a new tab, <kbd>⏎</kbd> takes you straight back." },
    fullchat: { v: WIRES.fullchat, t: "Chat in a tab of its own", d: "Type a question in the address bar and pick Chat. It searches the web, shows its sources, and wears your space's colours. <kbd>⌘</kbd><kbd>E</kbd> still opens the one beside the page." },
    chats: { v: WIRES.chats, t: "Your chats, in the Library", d: "Search them by name, site or anything said. Chats are now deleted a week after their last message. To keep yours, turn off Delete chats after a week in settings." },
    memory: { v: WIRES.memory, t: "Memory that tells you", d: "The AI picks up more of what you say about yourself, shows you what it kept, and lets you undo it. It stays out of answers it has nothing to do with. Memory is off until you turn it on." },
    trail: { v: WIRES.trail, t: "An AI sidebar that reads more", d: "Shops, feeds and dashboards make sense to it now, prices and ratings included. It also knows how you got to a page, which only a model on your own computer is told unless you change that." },
    pipfingers: { v: WIRES.pipfingers, t: "Move the player with two fingers", d: "Point at picture-in-picture and scroll on the trackpad: it goes where your fingers go. Flick it at a side of the screen and it tucks away." },
    pipauto: { v: WIRES.pipauto, t: "Videos that come with you", d: "Minimise a window, or swipe to another desktop on a Mac, and its playing video slides in as picture-in-picture. Come back and it returns to its tab." },
    peek: { v: WIRES.peek, t: "Hold <kbd>⌘</kbd> for the sidebar", d: "In compact mode, hold it for half a second and the hidden sidebar comes out. Let go and it's gone." },
    findset: { v: WIRES.findset, t: "Search Zia's settings", d: "Press <kbd>⌘</kbd><kbd>F</kbd> in Zia's settings and type what you're after. The Library is quicker to search too: it picks out the first thing it finds, and <kbd>⏎</kbd> opens it." },
    little: { v: WIRES.little, t: "And the little things", d: "The notes in the corner match the address bar, and have lost their exclamation marks. The site panel has reader view, and its extensions fold away. In settings, folders can lose their cross or centre their names." },
    rename: { v: WIRES.rename, t: "Downloads that name themselves", d: "Turn it on in settings, and each download gets a clear name from an AI service you choose, or one running on your own computer. It reads the page and even looks at photos. Undo puts the old name back." },
    ultra: { v: WIRES.ultra, t: "Ultra", d: "Zia's extra effects, on from the start: a thinking orb while a tab loads, the music player glowing in its artwork's colours, the open essential's colours drifting, and the Library's sections springing. Switch it off in Zia's settings for a calmer look." },
    flight: { v: WIRES.flight, t: "Downloads fly to the Library", d: "Save a file and it lifts off as a little row with its name, swoops away and drops into the Library button, the window dimming as it goes, as in Dia." },
    icons: { v: WIRES.icons, t: "5,166 icons, or your own", d: "Search Tabler's set by what you mean, not what it's called. Or right-click a folder and choose an SVG." },
  };

  const TOURS = {
    install: { eyebrow: "Welcome to Zia", list: ["intro", "ultra", "liquid", "chat", "numbers", "undo", "split", "color", "glassfolder", "cards", "tabpeek", "panels", "music", "address", "multiview", "pip", "pdf", "icons", "rename", "flight", "star"] },
    update: { eyebrow: "New in Zia", list: ["whatsnew", "easel", "easelkit", "easelshot", "shortlist", "suggest", "wherewas", "fullchat", "chats", "memory", "trail", "pipfingers", "pipauto", "peek", "findset", "little", "star"] },
  };

  // Numbered tabs and undo step through a little story, over and over
  const PAGE_COLORS = ["#2a2a2e", "#36363b", "#26303b", "#303035", "#3b3b40"];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const ROW = 7.8; // row pitch in cqw

  function selectRow(stage, i, rowsList = [...stage.querySelectorAll(".w-side .w-row")]) {
    const shown = rowsList.filter((r) => !r.classList.contains("closed"));
    const pos = shown.indexOf(rowsList[i]);
    stage.querySelector(".w-sel").style.transform = `translateY(${pos * ROW}cqw)`;
    stage.querySelector(".w-page").style.backgroundColor = PAGE_COLORS[i];
  }

  async function numbersLoop(stage) {
    const rowsList = [...stage.querySelectorAll(".w-side .w-row")];
    const say = stage.querySelector(".say");
    const digit = say.querySelector(".d");
    selectRow(stage, 0, rowsList);
    let n = 0;
    const targets = [2, 0, 4, 1];
    while (stage.isConnected) {
      const t = targets[n++ % targets.length];
      await wait(900);
      stage.classList.add("held");
      await wait(500);
      (digit.firstElementChild || digit).textContent = t + 1;
      say.classList.add("on");
      rowsList[t].classList.add("lit");
      await wait(900);
      stage.classList.remove("held");
      say.classList.remove("on");
      rowsList[t].classList.remove("lit");
      selectRow(stage, t, rowsList);
      await wait(700);
    }
  }

  async function undoLoop(stage) {
    const rowsList = [...stage.querySelectorAll(".w-side .w-row")];
    const say = stage.querySelector(".say");
    let n = 0;
    const closes = [1, 3];
    while (stage.isConnected) {
      const c = closes[n++ % closes.length];
      selectRow(stage, c, rowsList);
      await wait(1200);
      rowsList[c].classList.add("closed");
      selectRow(stage, c + 1, rowsList);
      await wait(1300);
      say.classList.add("on");
      await wait(150);
      rowsList[c].classList.remove("closed");
      selectRow(stage, c, rowsList);
      await wait(1100);
      say.classList.remove("on");
      await wait(500);
    }
  }

  async function iconsLoop(stage) {
    const folders = [...stage.querySelectorAll(".fr")];
    const cells = [...stage.querySelectorAll(".ig i")];
    const q = stage.querySelector(".search .q");
    while (stage.isConnected) {
      folders.forEach((f) => f.classList.remove("set", "on"));
      await wait(900);
      for (const f of folders) {
        const name = f.dataset.icon;
        f.classList.add("on");
        for (let i = 1; i <= Math.min(name.length, 6); i++) {
          q.textContent = name.slice(0, i).replace(/-/g, " ");
          await wait(90);
        }
        const cell = cells.find((c) => c.dataset.icon === name);
        cell?.classList.add("hit");
        await wait(500);
        f.classList.add("set");
        await wait(650);
        cell?.classList.remove("hit");
        f.classList.remove("on");
        q.textContent = "";
        await wait(250);
      }
      await wait(1600);
    }
  }

  async function splitLoop(stage) {
    const ghost = stage.querySelector(".ghost2");
    const cursor = stage.querySelector(".cursor");
    while (stage.isConnected) {
      // back to the start without being seen travelling there
      cursor.style.opacity = "0";
      await wait(250);
      ghost.style.transition = cursor.style.transition = "none";
      ghost.style.transform = cursor.style.transform = "";
      ghost.style.opacity = "0";
      stage.classList.remove("drag", "over", "done");
      void stage.offsetWidth;
      ghost.style.transition = cursor.style.transition = "";
      await wait(650);
      cursor.style.opacity = "1";
      ghost.style.opacity = "1";
      await wait(250);
      ghost.style.transform = "translate(22cqw, 6cqw) scale(.9)";
      cursor.style.transform = "translate(22cqw, 6cqw)";
      stage.classList.add("drag");
      await wait(1000);
      ghost.style.transform = "translate(31cqw, 8cqw) scale(.85)";
      cursor.style.transform = "translate(31cqw, 8cqw)";
      await wait(500);
      stage.classList.add("over");
      await wait(900);
      ghost.style.opacity = "0";
      stage.classList.remove("drag", "over");
      stage.classList.add("done");
      await wait(2200);
    }
  }

  async function starLoop(stage) {
    const btn = stage.querySelector(".btn2");
    const cursor = stage.querySelector(".cursor");
    while (stage.isConnected) {
      cursor.style.transition = "none";
      cursor.style.transform = "";
      cursor.style.opacity = "0";
      stage.classList.remove("on", "burst");
      void stage.offsetWidth;
      cursor.style.transition = "";
      await wait(500);
      cursor.style.opacity = "1";
      const b = btn.getBoundingClientRect(), s0 = stage.getBoundingClientRect(), c = cursor.getBoundingClientRect();
      const toX = b.left + b.width * 0.13 - c.left, toY = b.top + b.height * 0.72 - c.top;
      await wait(300);
      cursor.style.transform = `translate(${toX}px, ${toY}px)`;
      await wait(950);
      btn.classList.add("press");
      await wait(130);
      btn.classList.remove("press");
      stage.classList.add("on", "burst");
      await wait(2200);
      cursor.style.opacity = "0";
      await wait(700);
    }
  }

  async function pdfLoop(stage) {
    const thumbs = [...stage.querySelectorAll(".thumbs i")];
    const lines = stage.querySelector(".lines");
    let page = 0;
    while (stage.isConnected) {
      await wait(1900);
      page = (page + 1) % thumbs.length;
      thumbs.forEach((t, i) => t.classList.toggle("on", i === page));
      lines.style.transform = `translateY(${-page * 12}cqw)`;
    }
  }

  // a search typed a letter at a time, its suggestions changing with it
  async function suggestLoop(stage) {
    const q = stage.querySelector(".q");
    const list = [...stage.querySelectorAll(".r")];
    const words = [...stage.querySelectorAll(".w")];
    const STEPS = [["ja", ["japan", "jacket potato", "jazz"]], ["jazz", ["jazz near me", "jazz for studying", "jazz piano"]], ["jazz pi", ["jazz piano", "jazz piano chords", "jazz pianists"]]];
    const typed = STEPS.at(-1)[0];
    const show = (text) => {
      q.textContent = words[0].textContent = text;
      const found = STEPS.findLast(([t]) => text.startsWith(t))?.[1] || [];
      list[0].classList.toggle("in", !!text);
      words.slice(1).forEach((w, i) => {
        w.textContent = found[i] || "";
        list[i + 1].classList.toggle("in", !!found[i]);
      });
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      show(typed);
      return;
    }
    while (stage.isConnected) {
      stage.classList.remove("keys");
      show("");
      await wait(900);
      for (let i = 1; i <= typed.length; i++) {
        show(typed.slice(0, i));
        await wait(i === 4 ? 1000 : 190);
      }
      await wait(1100);
      stage.classList.add("keys");
      await wait(1900);
    }
  }

  function setHTML(el, html) {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
    el.replaceChildren(...[...doc.body.childNodes].map((n) => document.adoptNode(n)));
  }

  function trimKeys(root) {
    root.querySelectorAll("kbd, .w-key").forEach((k) => {
      if (!k.firstElementChild) {
        const span = document.createElement("span");
        span.textContent = k.textContent;
        k.replaceChildren(span);
      }
    });
  }

  function startWires(root) {
    trimKeys(root);
    root.querySelectorAll(".stage.numbers").forEach(numbersLoop);
    root.querySelectorAll(".stage.undo").forEach(undoLoop);
    root.querySelectorAll(".stage.icons").forEach(iconsLoop);
    root.querySelectorAll(".stage.split").forEach(splitLoop);
    root.querySelectorAll(".stage.star").forEach(starLoop);
    root.querySelectorAll(".stage.pdf").forEach(pdfLoop);
    root.querySelectorAll(".stage.suggest").forEach(suggestLoop);
  }

  // #install on a first install; #update-2.76.0 after a release that asks
  const hash = location.hash.slice(1);
  let mode = hash.startsWith("update") ? "update" : "install";
  // the version the update tour is for, shown as 2.76
  let version = (hash.split("-")[1] || "").split(".").slice(0, 2).join(".") || "";
  const GITHUB = "https://github.com/Kibb3n/zia";
  // Inside Zia the page tells Zia what to do with an event (Zia's own
  // functions can't be handed to it); on its own it opens the link itself
  const inZia = location.protocol === "chrome:";
  // three ways, so it gets through however Zen keeps the page apart: an
  // event, a message to the window, and a mark Zia looks for
  function tellZia(action, url) {
    const message = JSON.stringify({ action, url });
    document.dispatchEvent(new CustomEvent("ZiaWelcome", { detail: message }));
    try {
      window.parent.postMessage({ ziaWelcome: message }, "*");
    } catch (err) {}
    document.documentElement.setAttribute("data-zia-welcome", message);
  }
  function openGitHub() {
    if (inZia) tellZia("open", GITHUB);
    else window.open(GITHUB, "_blank", "noopener");
  }
  let at = 0;

  // With Zia's Ultra mode on (?ultra), the wordmark in liquid metal (metal.js),
  // one at a time: the slide you leave keeps its picture, unseen
  const ultra = new URLSearchParams(location.search).has("ultra");
  let metal = null;
  function metalMark(visual) {
    metal?.destroy();
    metal = null;
    const mark = visual.querySelector(".mark");
    if (mark && typeof window.ziaMetalText === "function") metal = window.ziaMetalText(mark);
  }

  function renderTour() {
    const tour = TOURS[mode];
    const el = document.getElementById("tour");
    setHTML(el, `
      <div class="track">${tour.list.map((key) => {
        const f = FEATURES[key];
        return `<section class="slide"><div class="visual">${f.v()}</div>
          <div class="copy"><div class="title">${f.t.replace("${version}", version)}</div><p class="desc">${f.d}</p></div></section>`;
      }).join("")}</div>
      <div class="foot">
        <div class="count"><span class="at">1</span> / ${tour.list.length}</div>
        <div class="btns"><button class="btn back">Back</button><button class="btn gh" hidden><svg viewBox="0 0 24 24"><path d="M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5"/></svg>Star on GitHub</button><button class="btn primary next">Next</button></div>
      </div>`);
    el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
    const track = el.querySelector(".track");
    const count = tour.list.length;
    const atEl = el.querySelector(".foot .count .at");
    // the buttons are looked for in the footer: a picture's parts can share
    // their names (the glass folder's back did, and took Back's clicks)
    const back = el.querySelector(".foot .back");
    const gh = el.querySelector(".foot .gh");
    gh.addEventListener("click", openGitHub);
    const next = el.querySelector(".foot .next");
    const slides = [...track.children];
    const go = (n) => {
      at = Math.max(0, Math.min(n, count - 1));
      slides.forEach((sl, i) => {
        sl.classList.toggle("cur", i === at);
        sl.classList.toggle("before", i < at);
        sl.classList.toggle("after", i > at);
      });

      // the picture starts from the beginning each time you land on it
      const visual = slides[at].querySelector(".visual");
      setHTML(visual, FEATURES[tour.list[at]].v());
      startWires(visual);
      if (ultra) metalMark(visual);
      atEl.textContent = at + 1;
      back.hidden = at === 0;
      gh.hidden = !FEATURES[tour.list[at]].gh;
      next.textContent = at === count - 1 ? "Start browsing" : "Next";
    };
    back.addEventListener("click", () => go(at - 1));
    next.addEventListener("click", () => (at === count - 1 ? done() : go(at + 1)));
    el.goTo = go;
    go(0);
    trimKeys(el);
  }


  // Zia takes the card away when told
  function done() {
    tellZia("done");
  }
  document.querySelector(".scrim").addEventListener("mousedown", (e) => {
    if (!e.target.closest(".deck")) done();
  });
  window.addEventListener("keydown", (e) => {
    const el = document.getElementById("tour");
    if (e.key === "Escape") done();
    if (e.key === "ArrowRight") el.goTo(at + 1);
    if (e.key === "ArrowLeft") el.goTo(at - 1);
  });


  // (metal.js loaded first: put on a wordmark already showing, it blinks)
  function start() {
    renderTour();
    trimKeys(document.body);
  }
  if (ultra) {
    const script = document.createElement("script");
    script.src = "metal.js";
    script.onload = script.onerror = start;
    document.head.append(script);
  } else {
    start();
  }
})();
