// Qaysi sovrin kimga tegishi. Har bir o'ringa eng kam do'st soni qo'yilishi mumkin.
// Reytingda birinchi turgan odam 1-o'rin shartini bajarmagan bo'lsa, bajargan eng yuqori o'rin sovrinini oladi,
// sharti bajarilmagan sovrin egasiz qoladi.

// scores kamayish tartibida. Javob: har bir odamga tegishli sovrin o'rni yoki null.
function places(scores, minimums) {
  const out = scores.map(() => null);
  let next = 0;
  minimums.forEach((min, i) => {
    if (next < scores.length && scores[next] >= Math.max(1, min)) out[next++] = i + 1;
  });
  return out;
}

// top: getTop() natijasi, kamida winners_count ta. Javob: Map user_id -> sovrin o'rni.
export function awards(top, contest) {
  const list = places(top.map((u) => u.score), contest.minimums);
  return new Map(top.map((u, i) => [u.user_id, list[i]]).filter(([, place]) => place));
}

// Yana nechta do'st bilan `limit`dan past bo'lmagan sovrin tegadi: { place, need }.
export function toPrize(top, contest, userId, score, limit = contest.minimums.length) {
  const others = top.filter((u) => u.user_id !== userId).map((u) => u.score);
  const targets = [score + 1, ...contest.minimums, ...others.map((s) => s + 1)].filter((s) => s > score).sort((a, b) => a - b);
  for (const target of targets) {
    const at = others.filter((s) => s >= target).length; // teng ballda oldin yetgan yuqori turadi
    const place = places([...others.slice(0, at), target, ...others.slice(at)], contest.minimums)[at];
    if (place && place <= limit) return { place, need: target - score };
  }
  return null;
}
