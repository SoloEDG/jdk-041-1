<script setup lang="ts">
import {
  ArrowLeftRight, Gauge, TriangleAlert,
} from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { tracks } from '../../track';
import {
  alignRoutes, analyseRoute, boundaryChecks, equalCornerProbe, formatMs, pct, sharedBoundaries, wetDryShares,
} from '../model/analysis';
import type { CornerInfo } from '../model/analysis';

const leftIndex = ref(0);
const rightIndex = ref(1);
const focus = ref<'A' | 'B'>('A');

function kmh(value: number): string {
  return `${Math.round(value * 26)} km/h`;
}

function cornerLabel(corner: CornerInfo): string {
  // 屏幕坐标 y 向下：负转角为左转（视觉逆时针），正转角为右转
  const turn = Math.round(corner.corner.turnDeg);
  return `V${corner.corner.index} ${turn < 0 ? '左' : '右'}${Math.abs(turn)}°`;
}

function couplingLabel(c: { merged: boolean; feasible: boolean; excess: number; safeExit: number }): string {
  if (c.merged) return '弯间切线重叠，必须合并为复合弯';
  if (!c.feasible) return '按上限出弯后刹不住';
  if (c.excess > 0.01) return `出弯需压到 ${kmh(c.safeExit)} 以下`;
  return '连接段足够';
}

const analyses = tracks.map((track) => analyseRoute(track));
const left = computed(() => analyses[leftIndex.value]);
const right = computed(() => analyses[rightIndex.value]);
const alignment = computed(() => alignRoutes(left.value, right.value));
const probe = equalCornerProbe();
const shared = computed(() => sharedBoundaries(left.value, right.value));
const wetDry = computed(() => wetDryShares(left.value, right.value));
const active = computed(() => (focus.value === 'A' ? left.value : right.value));

function band(corner: CornerInfo): string {
  const low = Math.round(corner.speed.low * 26);
  const high = Math.round(corner.speed.high * 26);
  return low === high ? `${low} km/h` : `${low}–${high} km/h`;
}

function surfaceName(surface: string): string {
  return surface === 'gravel' ? '碎石' : surface === 'tarmac' ? '柏油' : '草地';
}

function swap() {
  const current = leftIndex.value;
  leftIndex.value = rightIndex.value;
  rightIndex.value = current;
}
</script>

<template>
<section class="compare" aria-label="赛道难度对照">
  <header class="compare-head">
    <h2><ArrowLeftRight :size="18" /> 赛道难度对照</h2>
    <div class="pickers">
      <label>路线 A
        <select :value="leftIndex" @change="leftIndex = Number(($event.target as HTMLSelectElement).value)">
          <option v-for="(track, i) in tracks" :key="'a' + track.id" :value="i">{{ track.name }}</option>
        </select>
      </label>
      <button type="button" @click="swap">交换</button>
      <label>路线 B
        <select :value="rightIndex" @change="rightIndex = Number(($event.target as HTMLSelectElement).value)">
          <option v-for="(track, i) in tracks" :key="'b' + track.id" :value="i">{{ track.name }}</option>
        </select>
      </label>
    </div>
  </header>

  <div class="scoreboard">
    <article :class="['score', { lead: left.difficulty >= right.difficulty }]">
      <h3>{{ left.info.track.name }}</h3>
      <p class="big">{{ left.difficulty }}<small>/100</small></p>
      <p class="muted">碎石 {{ pct(left.gravelShare) }} · 弯 {{ left.corners.length }} · 最紧半径 {{ left.tightestRadius.toFixed(0) }} px</p>
      <p class="muted">安全圈 {{ formatMs(left.timeBand.highMs) }} · 极限圈 {{ formatMs(left.attackLap.timeMs) }}</p>
      <p class="muted">起步：V0 顶点、速度 0、朝向下一点（与游戏 spawn 一致）</p>
    </article>
    <article :class="['score', { lead: right.difficulty >= left.difficulty }]">
      <h3>{{ right.info.track.name }}</h3>
      <p class="big">{{ right.difficulty }}<small>/100</small></p>
      <p class="muted">碎石 {{ pct(right.gravelShare) }} · 弯 {{ right.corners.length }} · 最紧半径 {{ right.tightestRadius.toFixed(0) }} px</p>
      <p class="muted">安全圈 {{ formatMs(right.timeBand.highMs) }} · 极限圈 {{ formatMs(right.attackLap.timeMs) }}</p>
      <p class="muted">起步：V0 顶点、速度 0、朝向下一点（与游戏 spawn 一致）</p>
    </article>
  </div>

  <section class="block">
    <h4>公共弯道对齐（按实际行驶方向）</h4>
    <table>
      <thead><tr><th>#</th><th>A</th><th>B</th><th>转角差</th><th>朝向差</th><th>速度带 A</th><th>速度带 B</th></tr></thead>
      <tbody>
        <tr v-for="(pair, i) in alignment.pairs" :key="i">
          <td>{{ i + 1 }}</td>
          <td>{{ cornerLabel(pair.a) }} <em>{{ surfaceName(pair.a.corner.inSurface) }}→{{ surfaceName(pair.a.corner.outSurface) }}</em></td>
          <td>{{ cornerLabel(pair.b) }} <em>{{ surfaceName(pair.b.corner.inSurface) }}→{{ surfaceName(pair.b.corner.outSurface) }}</em></td>
          <td>{{ pair.turnDeltaDeg.toFixed(1) }}°</td>
          <td>{{ pair.headingDeltaDeg.toFixed(1) }}°</td>
          <td>{{ band(pair.a) }}</td>
          <td>{{ band(pair.b) }}</td>
        </tr>
      </tbody>
    </table>
    <p class="muted">
      仅 A 有：{{ alignment.onlyA.map((c) => cornerLabel(c)).join('、') || '—' }}；
      仅 B 有：{{ alignment.onlyB.map((c) => cornerLabel(c)).join('、') || '—' }}。
      判定阈值：同向、转角差 ≤22°、出弯朝向差 ≤22°、周向位置差 ≤15%。
    </p>
  </section>

  <section class="block">
    <h4>分段：可保持入弯车速 / 最晚制动 / 最低通过时间</h4>
    <div class="tabs">
      <button type="button" :aria-pressed="focus === 'A'" @click="focus = 'A'">{{ left.info.track.name }}</button>
      <button type="button" :aria-pressed="focus === 'B'" @click="focus = 'B'">{{ right.info.track.name }}</button>
    </div>
    <table>
      <thead>
        <tr><th>段</th><th>长度</th><th>路面</th><th>段末入弯速度</th><th>最晚制动</th><th>制动距离</th><th>理论下限（极限弧）</th><th>安全圈</th><th>状态</th></tr>
      </thead>
      <tbody>
        <tr v-for="sector in active.sectors" :key="sector.from.corner.index" :class="{ bad: !sector.brakeFeasible }">
          <td>{{ cornerLabel(sector.from) }} → {{ cornerLabel(sector.to) }}</td>
          <td>{{ sector.length.toFixed(0) }} px</td>
          <td>{{ sector.surfaces.map(surfaceName).join('+') }}</td>
          <td>{{ band(sector.to) }}</td>
          <td>{{ sector.brakeDistance < 1 ? '无需制动' : sector.latestBrakeBefore.toFixed(0) + ' px 前' }}</td>
          <td>{{ sector.brakeDistance < 1 ? '0 px' : sector.brakeDistance.toFixed(0) + ' px' }}</td>
          <td>{{ formatMs(sector.floorMs) }}</td>
          <td>{{ formatMs(sector.safeMs) }}</td>
          <td>
            <span v-if="sector.merged" class="warn"><TriangleAlert :size="12" />切线重叠，须并弯</span>
            <span v-else-if="!sector.brakeFeasible" class="warn"><TriangleAlert :size="12" />需提前到上一段制动</span>
            <span v-else-if="sector.brakeDistance >= sector.length" class="warn"><TriangleAlert :size="12" />制动距离超过本段</span>
            <span v-else class="ok">可保持</span>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="muted">“最晚制动”＝段末弯安全切线起点向前推一个完整制动距离；为负值或超过段长说明连接段放不下这次制动。理论下限按弧长/安全上限速度估算，安全圈是含制动窗口的整圈仿真。</p>
  </section>

  <section class="block">
    <h4>连续弯耦合（前一弯出弯 → 后一弯入弯）</h4>
    <table>
      <thead><tr><th>路线</th><th>弯对</th><th>连接段</th><th>出弯上限</th><th>入弯下界</th><th>制动距离</th><th>余量</th><th>结论</th></tr></thead>
      <tbody>
        <template v-for="analysis in [left, right]" :key="'c' + analysis.info.track.id">
          <tr v-for="c in analysis.couplings" :key="analysis.info.track.id + '-' + c.from.corner.index" :class="{ bad: !c.feasible }">
            <td>{{ analysis.info.track.name }}</td>
            <td>V{{ c.from.corner.index }}→V{{ c.to.corner.index }}</td>
            <td>{{ c.link.toFixed(0) }} px</td>
            <td>{{ kmh(c.exitHigh) }}</td>
            <td>{{ kmh(c.entryLow) }}</td>
            <td>{{ c.brakeDistance.toFixed(0) }} px</td>
            <td>{{ c.margin.toFixed(0) }} px</td>
            <td>{{ couplingLabel(c) }}</td>
          </tr>
        </template>
      </tbody>
    </table>
  </section>

  <section class="block">
    <h4>等长连续弯探针（宽弯 → 窄弯，对照驶法）</h4>
    <p class="muted">
      两个弯弧长都是 36 px（宽弯 R=74，窄弯 R=34）。孤立最短时间对「宽→窄」和「窄→宽」完全相同：
      {{ formatMs(probe.isolatedMs) }}，所以只看单段圈速无法区分。宽弯上限 {{ kmh(probe.capWide) }}，
      窄弯上限 {{ kmh(probe.capTight) }}，连接段 {{ probe.link }} px。
    </p>
    <table>
      <thead><tr><th>驶法</th><th>宽弯出口</th><th>窄弯入口</th><th>超出窄弯上限</th><th>通过时间</th><th>结果</th></tr></thead>
      <tbody>
        <tr :class="{ bad: !probe.fast.feasible }">
          <td>{{ probe.fast.label }}</td>
          <td>{{ kmh(probe.fast.firstExitSpeed) }}</td>
          <td>{{ kmh(probe.fast.secondEntrySpeed) }}</td>
          <td>{{ probe.fast.overshoot.toFixed(2) }} px/帧</td>
          <td>{{ formatMs(probe.fast.timeMs) }}</td>
          <td>{{ probe.fast.feasible ? '收得住' : '刹不住，冲进窄弯' }}</td>
        </tr>
        <tr :class="{ bad: !probe.capped.feasible }">
          <td>{{ probe.capped.label }}</td>
          <td>{{ kmh(probe.capped.firstExitSpeed) }}</td>
          <td>{{ kmh(probe.capped.secondEntrySpeed) }}</td>
          <td>{{ probe.capped.overshoot.toFixed(2) }} px/帧</td>
          <td>{{ formatMs(probe.capped.timeMs) }}</td>
          <td>{{ probe.capped.feasible ? '安全通过' : '仍超出' }}</td>
        </tr>
        <tr>
          <td>{{ probe.reverse.label }}</td>
          <td>{{ kmh(probe.reverse.firstExitSpeed) }}</td>
          <td>{{ kmh(probe.reverse.secondEntrySpeed) }}</td>
          <td>{{ probe.reverse.overshoot.toFixed(2) }} px/帧</td>
          <td>{{ formatMs(probe.reverse.timeMs) }}</td>
          <td>{{ probe.reverse.feasible ? '无需额外制动' : '超出' }}</td>
        </tr>
      </tbody>
    </table>
    <p class="warn-line"><TriangleAlert :size="13" /> {{ probe.note }}</p>
    <p class="muted">
      复现差异的驶法 A：宽弯内保持 {{ kmh(probe.capWide) }} 直到弧末 s=36 px，进入 26 px 连接段后立刻按住制动
      {{ probe.brakeFrames }} 帧——这正是 {{ kmh(probe.capWide) }}→{{ kmh(probe.capTight) }} 所需的全刹距离
      {{ probe.brakeDistance.toFixed(1) }} px 放不进 26 px 的情况；窄弯入口会以 {{ kmh(probe.fast.secondEntrySpeed) }}
      进入，此时已超出窄弯上限。安全值 A′：把宽弯出口压到 {{ kmh(probe.safeExit) }} 以内（仿真取
      {{ kmh(probe.capped.firstExitSpeed) }}），窄弯入口 {{ kmh(probe.capped.secondEntrySpeed) }}，可保持在 0.65 附近。
    </p>
  </section>

  <section class="block">
    <h4>路面边界：湿滑入弯后恢复柏油</h4>
    <table>
      <thead><tr><th>路线</th><th>边界弯</th><th>方向</th><th>碎石上限</th><th>柏油上限</th><th>跨边界落差</th><th>出弯恢复</th></tr></thead>
      <tbody>
        <template v-for="analysis in [left, right]" :key="'b' + analysis.info.track.id">
          <tr v-for="check in boundaryChecks(analysis)" :key="analysis.info.track.id + '-b' + check.corner.corner.index" :class="{ bad: check.recoveryFeasible === false }">
            <td>{{ analysis.info.track.name }}</td>
            <td>{{ cornerLabel(check.corner) }}</td>
            <td>{{ check.direction === 'wet→dry' ? '碎石→柏油' : '柏油→碎石' }}</td>
            <td>{{ kmh(check.capWet) }}</td>
            <td>{{ kmh(check.capDry) }}</td>
            <td>{{ (check.clampDelta * 26).toFixed(0) }} km/h</td>
            <td>
              <span v-if="check.direction !== 'wet→dry'">—（出弯仍在碎石，无恢复）</span>
              <span v-else-if="check.recoveryFeasible === null">—（下一段切线重叠）</span>
              <span v-else-if="check.recoveryFeasible">够：{{ check.recoveryNeeded.toFixed(0) }} / {{ check.recoveryAvailable.toFixed(0) }} px</span>
              <span v-else>不够：需 {{ check.recoveryNeeded.toFixed(0) }} px，仅 {{ check.recoveryAvailable.toFixed(0) }} px</span>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
    <p class="muted">
      关键机制：<code>drive()</code> 每帧按当前位置的路面限制速度，跨入更慢路面时速度被直接钳到该面上限，
      所以柏油→碎石不会要求“提前制动”，而是直接损失上表“跨边界落差”的那部分速度。
      真正能对照的是反方向：湿滑（碎石）入弯、出弯恢复柏油后，能用多少连接段把速度提回柏油上限。
      游戏没有独立湿滑参数，湿面按碎石 0.68 取下界、柏油 1.00 取上界，未给出的系数不插值。
    </p>
  </section>

  <section class="block">
    <h4>两个赛段的共享边界核对</h4>
    <table>
      <thead><tr><th>对齐弯</th><th>边界（A / B）</th><th>方向</th><th>湿面速度差 B−A</th><th>核对结论</th></tr></thead>
      <tbody>
        <tr v-for="share in shared" :key="'s' + share.pair.a.corner.index">
          <td>A{{ cornerLabel(share.pair.a) }} / B{{ cornerLabel(share.pair.b) }}</td>
          <td>
            A：{{ share.a ? (share.a.direction === 'wet→dry' ? '碎石→柏油' : '柏油→碎石') : '无边界' }}；
            B：{{ share.b ? (share.b.direction === 'wet→dry' ? '碎石→柏油' : '柏油→碎石') : '无边界' }}
          </td>
          <td>{{ !share.a || !share.b ? '—（单侧）' : share.sameDirection ? '同向' : '不同向' }}</td>
          <td>{{ share.capDelta === null ? '—' : (share.capDelta * 26).toFixed(0) + ' km/h' }}</td>
          <td>{{ share.note }}</td>
        </tr>
      </tbody>
    </table>
    <h5>湿滑入弯 → 恢复柏油：按转向角配对</h5>
    <table>
      <thead><tr><th>A 侧</th><th>B 侧</th><th>转角差</th><th>出弯恢复（需 / 可用）</th><th>结论</th></tr></thead>
      <tbody>
        <tr v-for="(pair, i) in wetDry" :key="'wd' + i">
          <td>{{ pair.left ? cornerLabel(pair.left.corner) + ' · ' + (pair.left.recoveryFeasible === true ? '够' : pair.left.recoveryFeasible === false ? '不够' : '切线重叠') : '—' }}</td>
          <td>{{ pair.right ? cornerLabel(pair.right.corner) + ' · ' + (pair.right.recoveryFeasible === true ? '够' : pair.right.recoveryFeasible === false ? '不够' : '切线重叠') : '—' }}</td>
          <td>{{ pair.turnDeltaDeg === null ? '—' : pair.turnDeltaDeg.toFixed(1) + '°' }}</td>
          <td>{{ pair.right ? `${pair.right.recoveryNeeded.toFixed(0)} / ${pair.right.recoveryAvailable.toFixed(0)} px` : pair.left ? `${pair.left.recoveryNeeded.toFixed(0)} / ${pair.left.recoveryAvailable.toFixed(0)} px` : '—' }}</td>
          <td>
            <span v-if="pair.sharedVerdict === 'both-fit'" class="ok">两侧都能兑现</span>
            <span v-else-if="pair.sharedVerdict === 'one-short'" class="warn"><TriangleAlert :size="12" />一侧恢复段不足</span>
            <span v-else-if="pair.sharedVerdict === 'both-short'" class="warn"><TriangleAlert :size="12" />两侧都不足</span>
            <span v-else>仅单侧有该组合</span>
          </td>
        </tr>
      </tbody>
    </table>
    <p class="muted">
      “共享边界”指两条路线在对齐弯上都有柏油/碎石交界。湿面速度差用同一几何半径下碎石与柏油上限之差表示；
      湿滑抓地本身未公开，表中只给差值与方向，不给出具体湿面系数。
      注意“出弯恢复”的可用距离取自该路线自己的耦合结果；北岭 V1 的下一段切线重叠，故没有可用恢复段。
    </p>
  </section>

  <section class="block">
    <h4>难度构成</h4>
    <div class="parts">
      <div v-for="analysis in [left, right]" :key="'p' + analysis.info.track.id" class="part">
        <h5>{{ analysis.info.track.name }} · {{ analysis.difficulty }}/100</h5>
        <div class="bar"><span :style="{ width: analysis.difficulty + '%' }" /></div>
        <ul>
          <li>弯向密集度 {{ analysis.difficultyParts.turns }}</li>
          <li>路面与衔接 {{ analysis.difficultyParts.surface }}</li>
          <li>制动压力 {{ analysis.difficultyParts.braking }}</li>
          <li>连弯耦合 {{ analysis.difficultyParts.chaining }}</li>
        </ul>
      </div>
    </div>
    <p class="muted"><Gauge :size="13" /> 数值只用于选关排序，口径与上方表格相同（公开控制参数 + 线段路网），不代表隐藏物理。</p>
  </section>
</section>
</template>

<style scoped>
.compare { display: grid; gap: 12px; border: 1px solid #4c6b62; border-radius: 6px; padding: 12px; background: #1d3330; }
.compare-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.compare-head h2 { margin: 0; font-size: 16px; display: flex; align-items: center; gap: 6px; }
.pickers { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.pickers label { display: flex; align-items: center; gap: 4px; font-size: 12px; }
.scoreboard { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 8px; }
.score { border: 1px solid #44625a; border-radius: 5px; padding: 8px 10px; background: #223d38; }
.score.lead { border-color: #fdce7e; }
.score h3 { margin: 0 0 4px; font-size: 14px; }
.score .big { margin: 0; font-size: 30px; font-weight: 700; color: #ffd098; line-height: 1; }
.score .big small { font-size: 12px; color: #9fc2b6; margin-left: 2px; }
.muted { color: #9fc2b6; font-size: 12px; margin: 4px 0 0; }
.block { border-top: 1px solid #35524a; padding-top: 10px; }
.block h4 { margin: 0 0 6px; font-size: 13px; color: #cdeadd; }
table { width: 100%; border-collapse: collapse; font-size: 12px; }
th, td { text-align: left; padding: 4px 5px; border-bottom: 1px solid #2c4740; vertical-align: top; }
th { color: #9fc2b6; font-weight: 600; }
td em { color: #9fc2b6; font-style: normal; }
tr.bad td { color: #ffb59a; }
.tabs { display: flex; gap: 5px; margin-bottom: 6px; }
.tabs button[aria-pressed='true'] { border-color: #fdce7e; color: #ffe6bd; }
.warn { color: #ffb59a; display: inline-flex; align-items: center; gap: 3px; }
.ok { color: #9fe0b2; }
.warn-line { color: #ffcf9a; font-size: 12px; display: flex; gap: 5px; align-items: flex-start; }
.parts { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 8px; }
.part h5 { margin: 0 0 5px; font-size: 12px; }
.part ul { margin: 5px 0 0; padding-left: 16px; font-size: 12px; color: #b4d8c9; }
.bar { height: 7px; background: #162825; border-radius: 4px; overflow: hidden; }
.bar span { display: block; height: 100%; background: linear-gradient(90deg, #7fbfa2, #fdce7e); }
</style>
