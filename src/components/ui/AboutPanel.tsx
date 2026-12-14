/** 关于与图例: what this is, how to read the map, the keys, and the sources of the map. */
import { AnimatePresence, motion } from 'motion/react'
import type { CityNetwork } from '../../types/network'

const spring = { type: 'spring' as const, stiffness: 420, damping: 34 }

const KEYS: [string, string][] = [
  ['/', '搜索站名或风物'],
  ['← →', '沿线上一站 / 下一站'],
  ['+ −', '放大 / 缩小'],
  ['0', '回到全图'],
  ['Esc', '返回上一层 / 关闭面板'],
]

/** List each schematic layer with its own scope and evidence. */
export function AboutPanel({ open, city, loreCount, onClose }: { open: boolean; city: CityNetwork; loreCount: number; onClose(): void }) {
  const { source, districtOverlay, context } = city
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div className="about-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onPointerDown={onClose} />
          <motion.aside
            className="about glass"
            role="dialog"
            aria-label="关于 Metro Lore"
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.14 } }}
            transition={spring}
          >
            <h2 className="about-title">把通勤线网读成一本风物志</h2>
            <p className="about-p">
              {loreCount ? `已收录 ${loreCount} 个站名的风物。` : ''}点换乘站会亮起可换乘的线路。在站名上方选一条线，即可沿它逐站阅读。点已选的色块，可看整条线的站序。
            </p>

            <h3 className="about-h">图例</h3>
            <ul className="about-legend">
              <li>
                <svg viewBox="0 0 28 14" aria-hidden="true">
                  <path d="M1 7h26" className="lg-line" />
                  <circle cx="14" cy="7" r="3.6" className="lg-ring" />
                </svg>
                车站
              </li>
              <li>
                <svg viewBox="0 0 28 14" aria-hidden="true">
                  <path d="M1 7h26" className="lg-line" />
                  <circle cx="14" cy="7" r="5" className="lg-xfer" />
                </svg>
                换乘站
              </li>
              <li>
                <svg viewBox="0 0 28 14" aria-hidden="true">
                  <path d="M1 7h26" className="lg-line" />
                  <circle cx="14" cy="7" r="6.6" className="lg-glow" />
                  <circle cx="14" cy="7" r="3.6" className="lg-ring" />
                  <circle cx="14" cy="7" r="1.4" className="lg-dot" />
                </svg>
                有风物小记
              </li>
              <li>
                <svg viewBox="0 0 28 14" aria-hidden="true">
                  <path d="M1 7h26" className="lg-planned" />
                  <circle cx="14" cy="7" r="3.6" className="lg-ring lg-dash" />
                </svg>
                暂未开通
              </li>
              <li>
                <svg viewBox="0 0 28 14" aria-hidden="true">
                  <circle cx="5" cy="7" r="3.2" className="lg-ring" />
                  <path d="M9 7h10" className="lg-oog" />
                  <circle cx="23" cy="7" r="3.2" className="lg-ring" />
                </svg>
                出站换乘
              </li>
            </ul>

            <h3 className="about-h">怎样读一站</h3>
            <p className="about-src">「地名沿革」记录地名的历史与不同说法。「相关地标」介绍附近的建筑、道路或机构。「词源待考」只列已查到的线索。每篇末尾可查出处。</p>
            <p className="about-src">搜两个字以上的旧地名、拟用站名或风物关键词，可以找到提到它们的车站。部分车站的「本站沿革」可按日期打开对应的原文。</p>

            <h3 className="about-h">线路与年代</h3>
            <p className="about-src">点通车日期，看当年开通的区段和线路档案。年份轴按首次载客显示，站位沿用现图。有更名记录的车站显示当时的名字，例如 2007 年的皇岗站。运营单位列现行分工。</p>

            <h3 className="about-h">操作</h3>
            <dl className="about-keys">
              {KEYS.map(([k, v]) => (
                <div key={k}>
                  <dt>
                    {k.split(' ').map((part) => (
                      <kbd key={part}>{part}</kbd>
                    ))}
                  </dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>

            {source?.title && (
              <>
                <h3 className="about-h">线网来源</h3>
                <p className="about-src">
                  据{source.url ? <a href={source.url} target="_blank" rel="noreferrer">《{source.title}》</a> : `《${source.title}》`}重绘，开通状态依原图{source.publisherCredit ? `。原图由${source.publisherCredit}编制` : ''}。
                </p>
              </>
            )}
            {districtOverlay && (
              <>
                <h3 className="about-h">区划示意</h3>
                <p className="about-src">{districtOverlay.scope}</p>
                <ul className="about-district-sources">
                  {districtOverlay.references.map((reference) => (
                    <li key={reference.url}><a href={reference.url} target="_blank" rel="noreferrer">{reference.title}</a></li>
                  ))}
                </ul>
              </>
            )}
            {context?.roads?.length && (
              <>
                <h3 className="about-h">道路示意</h3>
                <p className="about-src">放大看路名与高速编号。位置和弯道随线网调整，只示意走向，不显示路况、出入口或通行路线。</p>
                {Object.entries({ motorway: '高速公路', express: '快速路与跨湾通道', arterial: '主干道' }).map(([kind, title]) => {
                  const entries = context.roads!.filter((road) => road.kind === kind)
                  return entries.length > 0 && (
                    <details key={kind} className="road-index">
                      <summary>{title} · {entries.length} 段</summary>
                      <ul className="about-district-sources">
                        {entries.map(({ name, code, extent, reference }) => (
                          <li key={name}>
                            <a href={reference.url} target="_blank" rel="noreferrer" title={reference.title}>{code && `${code} `}{name} · {extent}</a>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )
                })}
              </>
            )}
            {context?.crossing && (
              <>
                <h3 className="about-h">{context.crossing.name} · 口岸段</h3>
                <p className="about-src">过关后可转乘港铁。图上画出两支线经{context.crossing.via.name}往{context.crossing.towards}的关系。点站名读沿革，也能用繁体、英文查找。港铁站不计入深圳站数。</p>
                <ul className="about-district-sources">
                  {context.crossing.references.map((ref) => <li key={ref.url}><a href={ref.url} target="_blank" rel="noreferrer">{ref.title}</a></li>)}
                </ul>
              </>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
