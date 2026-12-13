import { AnimatePresence, motion } from 'motion/react'
import type { DistrictOverlay, NetworkSource } from '../../types/network'

const spring = { type: 'spring' as const, stiffness: 420, damping: 34 }

const KEYS: [string, string][] = [
  ['/', '搜索站名'],
  ['← →', '沿线上一站 / 下一站'],
  ['+ −', '放大 / 缩小'],
  ['0', '回到全图'],
  ['Esc', '返回上一层 / 关闭面板'],
]

export function AboutPanel({ open, source, districtOverlay, loreCount, onClose }: { open: boolean; source?: NetworkSource; districtOverlay?: DistrictOverlay; loreCount: number; onClose(): void }) {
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
              点开任意车站，读它的站名由来与民俗掌故。词条只收录能溯源的考据{loreCount ? `，目前已有 ${loreCount} 站` : ''}；尚未考据的车站同样可以点开，并沿线漫游到最近的一则。点开线路，可以看它的站序、换乘与沿线风物。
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
                已考据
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
                  据《{source.title}》重绘{source.publisherCredit ? `，原图编制：${source.publisherCredit}` : ''}。示意图坐标，不作测量依据。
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
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )
}
