let state;
let checking=false;
const $=s=>document.querySelector(s);
const $$=s=>[...document.querySelectorAll(s)];
function account(){return state?.accounts.find(a=>a.id===state.activeAccountId)||null}
function badgeHTML(rank){const letter=rank.tier[0];return `<div class="badge ${rank.tier.toLowerCase()}"><div class="badge-core">${letter}</div></div>`}
function render(){
  const a=account();
  $('#dotaStatus').textContent=state.dotaRunning?'● Dota 2 detected':'● Dota not detected';
  $('#dotaStatus').style.color=state.dotaRunning?'#59dc8b':'';
  $('#dotaDot').classList.toggle('on',state.dotaRunning);
  $('#alwaysOnTop').checked=state.settings.alwaysOnTop; $('#clickThrough').checked=state.settings.clickThrough; $('#launchAtStartup').checked=state.settings.launchAtStartup; $('#sound').checked=state.settings.sound;
  $('#winLP').value=state.settings.winLP; $('#lossLP').value=state.settings.lossLP; $('#pollSeconds').value=state.settings.pollSeconds;
  if(!a){$('#accountName').textContent='No account';$('#rankLabel').textContent='Bronze IV';$('#lpLabel').textContent='0 LP';$('#nextLabel').textContent='Add an account';$('#progressFill').style.width='0%';$('#badge').outerHTML=badgeHTML({tier:'Bronze'}).replace('class="badge','id="badge" class="badge');}
  else{
    $('#accountName').textContent=a.name;$('#rankLabel').textContent=a.rank.label;$('#lpLabel').textContent=`${a.rank.lp} LP`;
    $('#nextLabel').textContent=a.rank.top?'Top ladder':`${100-a.rank.lp} LP to promotion`;$('#progressFill').style.width=`${Math.min(100,a.rank.lp)}%`;
    $('#badge').outerHTML=badgeHTML(a.rank).replace('class="badge','id="badge" class="badge');
    $('#compactBadge').innerHTML=badgeHTML(a.rank);$('#compactRank').textContent=a.rank.label;$('#compactLP').textContent=`${a.rank.lp} LP`;
  }
  renderHistory(a);renderStats(a);renderAccounts();
  $('#seasonName').textContent=state.season?.name||'Season 1';
  $('#seasonRecord').textContent=a?`${a.stats.wins}W ${a.stats.losses}L`:'0W 0L';
  $('#dashboard').classList.toggle('hidden',state.settings.compact);$('#compactView').classList.toggle('hidden',!state.settings.compact);
}
function renderHistory(a){
  if(!a){$('#summary').innerHTML='';$('#historyList').innerHTML='<div class="history-item">Add an account to begin.</div>';return}
  const st=a.stats;
  $('#summary').innerHTML=`<div class="stat"><b>${st.wins}</b><span>WINS</span></div><div class="stat"><b>${st.losses}</b><span>LOSSES</span></div><div class="stat"><b>${st.winRate}%</b><span>WIN RATE</span></div>`;
  const current=a.history.filter(h=>(h.seasonId||'season-1')===(state.season?.id||'season-1'));
  $('#historyList').innerHTML=current.length?current.map(h=>`<div class="history-item"><div class="left"><b>${h.result==='win'?'✅':'❌'}</b><div>${h.after.label}<small>${h.source==='automatic'?'🔄 Automatic':'✋ Manual'}${h.matchId?' • '+h.matchId:''}${h.duration?' • '+Math.floor(h.duration/60)+'m':''}</small></div></div><strong>${h.delta>0?'+':''}${h.delta} LP</strong></div>`).join(''):'<div class="history-item">No matches recorded this season.</div>';
}
function renderStats(a){
  if(!a){$('#statsGrid').innerHTML='<div class="history-item">Add an account to view stats.</div>';$('#seasonHistory').innerHTML='';return}
  const st=a.stats;
  const streak=st.currentStreak>0?`${st.currentStreak} wins`:st.currentStreak<0?`${Math.abs(st.currentStreak)} losses`:'None';
  $('#statsGrid').innerHTML=`<div class="stat-card"><span>Current streak</span><b>${streak}</b></div><div class="stat-card"><span>Longest win streak</span><b>${st.longestWinStreak}</b></div><div class="stat-card"><span>Peak rank</span><b>${a.highestRank.label}</b></div><div class="stat-card"><span>Season games</span><b>${st.games}</b></div><div class="stat-card"><span>Current rating</span><b>${a.totalLP}</b></div><div class="stat-card"><span>Favorite hero ID</span><b>${st.favoriteHeroId||'None yet'}</b></div>`;
  $('#seasonHistory').innerHTML=(a.seasons||[]).length?(a.seasons||[]).map(x=>`<div class="season-item"><div><b>${x.name}</b><small>${x.stats.wins}W ${x.stats.losses}L • ${x.stats.winRate}%</small></div><strong>${x.finalRank.label}</strong></div>`).join(''):'<div class="history-item">No completed seasons yet.</div>';
}
function renderAccounts(){
  $('#accountList').innerHTML=state.accounts.map(a=>`<div class="account-item ${a.id===state.activeAccountId?'active':''}" data-id="${a.id}"><div><b>${a.name}</b><small>${a.rank.label} • ${a.rank.lp} LP • ${a.accountId}</small></div><div class="account-actions"><button data-select="${a.id}" title="Use account">✅</button><button data-remove="${a.id}" title="Remove">🗑️</button></div></div>`).join('')||'<div class="account-item">No accounts added.</div>';
  $$('[data-select]').forEach(b=>b.onclick=async()=>{state=await window.turboRank.selectAccount(b.dataset.select);render()});
  $$('[data-remove]').forEach(b=>b.onclick=async()=>{if(confirm('Remove this local profile and its rank history?')){state=await window.turboRank.removeAccount(b.dataset.remove);render()}});
}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.remove('hidden');clearTimeout(t._timer);t._timer=setTimeout(()=>t.classList.add('hidden'),3500)}
async function action(fn){try{return await fn()}catch(e){toast(e.message||String(e))}}
$('#winBtn').onclick=()=>action(async()=>window.turboRank.manualResult('win'));
$('#lossBtn').onclick=()=>action(async()=>window.turboRank.manualResult('loss'));
$('#undoBtn').onclick=()=>action(async()=>{await window.turboRank.undo();toast('Last result undone.')});
$('#checkBtn').onclick=()=>action(async()=>{const r=await window.turboRank.checkMatches();toast(r.message)});
$('#addAccountOpen').onclick=()=>$('#modal').classList.remove('hidden');$('#cancelModal').onclick=()=>$('#modal').classList.add('hidden');
$('#accountForm').onsubmit=e=>action(async()=>{e.preventDefault();state=await window.turboRank.addAccount({input:$('#accountInput').value,name:$('#accountDisplay').value});$('#modal').classList.add('hidden');e.target.reset();render();toast('Account added.')});
$('#scanSteam').onclick=()=>action(async()=>{const found=await window.turboRank.getSteamAccounts();$('#steamFound').innerHTML=found.length?found.map(a=>`<div class="steam-item"><div><b>${a.personaName||a.accountName||a.accountId}</b><small>${a.accountId}${a.mostRecent?' • most recent':''}</small></div><button data-steam='${JSON.stringify(a).replaceAll("'","&#39;")}'>＋</button></div>`).join(''):'<div class="steam-item">Steam accounts not found in the default folder.</div>';$$('[data-steam]').forEach(b=>b.onclick=async()=>{const a=JSON.parse(b.dataset.steam);try{state=await window.turboRank.addAccount({input:a.accountId,name:a.personaName||a.accountName});render();toast('Steam account added.')}catch(e){toast(e.message)}})});
$$('.tabs button').forEach(b=>b.onclick=()=>{$$('.tabs button').forEach(x=>x.classList.remove('active'));$$('.panel').forEach(x=>x.classList.remove('active'));b.classList.add('active');$('#'+b.dataset.tab).classList.add('active')});
['alwaysOnTop','clickThrough','launchAtStartup','sound'].forEach(id=>$('#'+id).onchange=async e=>{state=await window.turboRank.updateSettings({[id]:e.target.checked});render()});
['winLP','lossLP','pollSeconds'].forEach(id=>$('#'+id).onchange=async e=>{state=await window.turboRank.updateSettings({[id]:Number(e.target.value)});render()});
$$('[data-window]').forEach(b=>b.onclick=()=>window.turboRank.windowAction(b.dataset.window));
$('#compactBtn').onclick=async()=>{state=await window.turboRank.setMode(!state.settings.compact);render()};
$('#expandBtn').onclick=async()=>{state=await window.turboRank.setMode(false);render()};
$('#communitySiteBtn').onclick=()=>window.turboRank.openCommunitySite();
$('#exportProfileBtn').onclick=()=>action(async()=>{const r=await window.turboRank.exportCommunityProfile();if(r.ok)toast('Profile JSON exported. Add it to website/data/players, then rebuild the site data.')});
$('#resetSeasonBtn').onclick=()=>action(async()=>{const name=prompt('Name the next season:',`Season ${Number((state.season?.id?.match(/\d+/)||['1'])[0])+1}`);if(!name)return;if(!confirm('Archive current standings and reset every local account to Bronze IV?'))return;state=await window.turboRank.resetSeason(name);render();toast(`${name} started.`)});
$('#compactView').ondblclick=async e=>{if(e.target.closest('button'))return;state=await window.turboRank.setMode(false);render()};
window.turboRank.onState(s=>{state=s;render()});window.turboRank.onDota(v=>{state.dotaRunning=v;render()});window.turboRank.onCheck(v=>{$('#syncStatus').textContent=v.checking?'Checking…':'Ready';$('#checkBtn').disabled=v.checking});
window.turboRank.onResult(item=>{const promoted=item.before.label!==item.after.label;$('#animBadge').innerHTML=badgeHTML(item.after);$('#animTitle').textContent=promoted?(item.delta>0?'PROMOTED':'DEMOTED'):(item.result==='win'?'VICTORY':'DEFEAT');$('#animChange').textContent=`${item.delta>0?'+':''}${item.delta} LP`;$('#animRank').textContent=`${item.after.label} • ${item.after.lp} LP`;$('#animation').classList.remove('hidden');if(state.settings.sound){try{const ac=new AudioContext(),o=ac.createOscillator(),g=ac.createGain();o.connect(g);g.connect(ac.destination);o.frequency.value=item.result==='win'?660:220;g.gain.setValueAtTime(.08,ac.currentTime);g.gain.exponentialRampToValueAtTime(.001,ac.currentTime+.45);o.start();o.stop(ac.currentTime+.45)}catch{}}setTimeout(()=>$('#animation').classList.add('hidden'),promoted?4200:2200)});
window.turboRank.getState().then(s=>{state=s;render()});
