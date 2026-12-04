'use strict';
// Ported from crab-buddy (https://github.com/pvjbuilds/crab-buddy), TypeScript to plain JavaScript, with small changes
// for this app (no <style> or style= outside the SVG image, one pure CommonJS module that also runs inside a page).
// MIT License. Copyright (c) 2026 pvjbuilds. The full licence text is in THIRD_PARTY_NOTICES in the cockpit folder.
// Cockpit only: not part of the Graphite Glass theme pack.
// The crab's art: one standalone SVG per mood and take, pure CSS animation, 122 takes of 31 moods.
// crabArt(mood, take, season, year) returns SVG markup; crabImage(...) returns it as a data: URI for an <img>,
// so each take keeps its own <style> (the page CSP only allows nonce styles) and takes cannot clash.

// ---- calendar scenes (hooks/calendar-scenes.ts) ----
const calendarSceneArt = (function () {

  const I = '#1F1E1D', G = '#8E929A', B = '#7A4A26', Y = '#F5C542'
  const FUR = '#C3CBD6', SKY = '#85B7EB', BLUE = '#378ADD', GREEN = '#1D9E75', RED = '#E24B4A', PINK = '#D4537E', SAND = '#C8A165'
  const r = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`
  const g = (cls, body) => `<g class="${cls}">${body}</g>`
  const text = (x, y, size, body, color = I) => `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" fill="${color}">${body}</text>`
  const clock = (x, y, size = 7) => r(x, y, size, size, BLUE) + r(x + 1, y + 1, size - 2, size - 2, FUR)
    + r(x + size / 2, y + 1, 1, size / 2, I) + r(x + size / 2, y + size / 2, 2, 1, I)
  const laptop = r(24, 25, 7, 1, G) + g('cb-lid', r(24, 18, 7, 7, I) + r(25, 19, 5, 4, SKY))
  const shades = g('cb-drop-shades', r(8, 12, 5, 3, I) + r(13, 12, 5, 1, I) + r(18, 12, 5, 3, I))
  const puff = (x, y) => r(x, y, 2, 1, FUR) + r(x + 1, y - 1, 1, 3, FUR)

  function calendarSceneArt(look, scene) {
    if (scene < 1 || scene > 6) return
    const key = `${look === 'friday' ? 'F' : look === 'weekend' ? 'W' : 'S'}${scene}`
    let css = '.cb-authored .cb-all,.cb-authored .cb-bd{transform-origin:50% 100%}.cb-authored .cb-ar,.cb-authored .cb-ey{transform-origin:50% 50%}', prop = '', beside = ''
    const anim = (selector, name, frames, timing = 'ease-in-out') => {
      const id = `cb-s14-${key}-${name}`
      css += `.cb-authored ${selector}{animation:${id} 14s ${timing} infinite}@keyframes ${id}{${frames}}`
    }
    // Each action has anticipation, a held response (at least 5% = .7 s), and a final payoff.
    const act = (eyes, claw, body) => {
      anim('.cb-ey', 'eyes', eyes); anim('.cb-ar', 'claw', claw); anim('.cb-bd', 'body', body)
    }
    const glance = '0%,12%,100%{transform:none}18%,32%{transform:translateX(2px)}40%,54%{transform:translateX(-1px)}76%,92%{transform:translateY(-1px)}'
    const reach = '0%,16%,100%{transform:none}20%,28%{transform:translate(1px,1px)}34%,48%{transform:translate(3px,3px)}52%,62%{transform:translate(1px,1px)}78%,90%{transform:translateY(-3px)}'
    const tired = '0%,16%,36%,64%,100%{transform:none}20%,28%{transform:translateY(1px)}42%,52%{transform:translateX(1px)}78%,94%{transform:translateY(1px)}'
    const bob = '0%,16%,36%,64%,100%{transform:none}20%,28%{transform:translateY(1px)}42%,52%{transform:translateX(-1px)}78%,90%{transform:translateY(-2px)}'
    switch (key) {
      case 'F1': // glance -> slam -> two dusts -> shades
        beside = g('cb-laptop', laptop)
        prop = shades + g('cb-dust', puff(27, 19) + puff(29, 22))
        css += '.cb-lid{transform-origin:50% 100%}'
        anim('.cb-lid', 'slam', '0%,30%{transform:scaleY(1)}34%,100%{transform:scaleY(.12)}')
        anim('.cb-dust', 'dust', '0%,46%,57%,68%,100%{opacity:0;transform:none}49%,54%,60%,65%{opacity:1;transform:translateX(1px)}')
        anim('.cb-drop-shades', 'shades', '0%,72%{opacity:0;transform:translateY(-3px)}78%,100%{opacity:1;transform:none}')
        act(glance, '0%,24%,44%,70%,100%{transform:none}28%{transform:translateY(-1px)}34%,40%{transform:translate(3px,7px)}49%,54%,60%,65%{transform:translate(2px,2px) rotate(-12deg)}78%,90%{transform:translateY(-2px)}', bob)
        break
      case 'F2': // five days -> flash -> hop
        beside = g('cb-week-bar', r(-6, 19, 9, 5, I) + Array.from({ length: 5 }, (_, i) =>
          r(-5 + i * 1.4, 20, 1, 3, FUR) + g(`cb-day${i}`, r(-5 + i * 1.4, 20, 1, 3, GREEN))).join(''))
        for (let i = 0; i < 5; i++) anim(`.cb-day${i}`, `tick${i}`, `0%,${12 + i * 11}%{opacity:0}${17 + i * 11}%,100%{opacity:1}`, 'steps(1)')
        anim('.cb-week-bar', 'flash', '0%,64%,76%,100%{opacity:1}68%{opacity:.35}72%{opacity:1}')
        act('0%,10%,100%{transform:none}17%,25%{transform:translateX(-2px)}28%,36%{transform:translateX(-1.5px)}39%,47%{transform:translateX(-1px)}50%,58%{transform:translateX(-.5px)}61%,72%{transform:none}80%,92%{transform:translateY(-1px)}', reach, bob)
        anim('.cb-all', 'hop', '0%,74%,94%,100%{transform:none}76%{transform:translateY(1px)}80%,88%{transform:translateY(-3px)}92%{transform:translateY(1px)}')
        break
      case 'F3': // hang -> swing -> tiptoe -> look back
        beside = g('cb-ooo', r(29, 13, 1, 13, B) + g('cb-sign', r(23, 17, 8, 5, SAND) + text(23.3, 20.7, 3.1, 'OOO')))
        css += '.cb-sign{transform-origin:80% 0}'
        anim('.cb-sign', 'hang', '0%,16%{transform:translateY(3px)}24%,30%{transform:rotate(-10deg)}38%,44%{transform:rotate(8deg)}52%,58%{transform:rotate(-3deg)}64%,100%{transform:none}')
        act('0%,14%,100%{transform:none}20%,32%{transform:translateX(2px)}60%,70%{transform:translateX(-1px)}82%,94%{transform:translateX(2px)}', reach, bob)
        anim('.cb-all', 'tiptoe', '0%,62%,100%{transform:none}66%{transform:translate(-1px,-1px)}72%,94%{transform:translateX(-2px)}')
        anim('.cb-la', 'step', '0%,64%,76%,100%{transform:none}68%,73%{transform:translateY(-1px)}')
        break
      case 'F4': // lower ball -> floor lights -> dance, bigger last
        beside = g('cb-disco', g('cb-mirror', r(-2, 8, 1, 2, G) + r(-4, 10, 5, 1, G) + r(-5, 11, 7, 4, G) + r(-4, 15, 5, 1, G) + r(-4, 12, 2, 1, FUR) + r(-1, 14, 2, 1, FUR))
          + g('cb-lights', r(-4, 26, 2, 1, PINK) + r(6, 26, 2, 1, BLUE) + r(16, 26, 2, 1, Y) + r(26, 26, 2, 1, GREEN)))
        anim('.cb-mirror', 'lower', '0%,12%{transform:translateY(-5px)}24%,100%{transform:none}')
        anim('.cb-lights', 'sweep', '0%,24%{opacity:0;transform:none}30%,38%{opacity:1;transform:translateX(2px)}46%,54%{opacity:1;transform:translateX(-2px)}66%,76%{opacity:1;transform:translateX(3px)}86%,100%{opacity:1;transform:none}')
        act(glance, '0%,22%,100%{transform:none}30%,38%{transform:translateY(-2px) rotate(-8deg)}46%,54%{transform:translateY(1px)}76%,90%{transform:translateY(-4px) rotate(-15deg)}', bob)
        anim('.cb-all', 'dance', '0%,24%,100%{transform:none}30%,38%{transform:translateX(-1px) rotate(-3deg)}46%,54%{transform:translateX(1px) rotate(3deg)}76%,90%{transform:translateY(-2px) rotate(-5deg)}')
        break
      case 'F5': // box -> lid -> slice -> bite -> happy bob
        beside = g('cb-pizza', g('cb-pizza-box', r(23, 23, 8, 3, SAND) + g('cb-pizza-lid', r(23, 22, 8, 1, RED))))
        prop = g('cb-pizza-mouth', r(21, 17, 2, 1, I)) + g('cb-slice', r(24, 20, 5, 1, B) + r(24, 21, 4, 1, Y) + r(25, 22, 2, 1, Y) + g('cb-bite', r(26, 23, 1, 1, Y)) + r(25, 21, 1, 1, RED))
        css += '.cb-pizza-lid{transform-origin:50% 100%}'
        anim('.cb-pizza-box', 'arrive', '0%,10%{transform:translateX(7px);opacity:0}20%,100%{transform:none;opacity:1}')
        anim('.cb-pizza-lid', 'open', '0%,26%{transform:none}34%,100%{transform:translateY(-3px) rotate(-12deg)}')
        anim('.cb-slice', 'eat', '0%,36%{opacity:0;transform:none}42%,50%{opacity:1;transform:none}58%,84%{opacity:1;transform:translate(-5px,-4px)}94%,100%{opacity:0;transform:translate(-5px,-4px)}')
        anim('.cb-pizza-mouth', 'mouth', '0%,52%,90%,100%{opacity:0}58%,84%{opacity:1}')
        anim('.cb-bite', 'bite', '0%,62%{opacity:1}68%,100%{opacity:0}')
        act(glance, reach, '0%,16%,36%,70%,100%{transform:none}20%,28%{transform:translateY(1px)}56%,64%{transform:translateX(1px)}78%,86%{transform:translateY(-2px)}90%,96%{transform:translateY(-1px)}')
        break
      case 'F6': // land -> inspect -> avert eyes -> push away
        beside = g('cb-envelope', r(24, 20, 7, 5, FUR) + r(25, 21, 1, 1, G) + r(26, 22, 3, 1, G) + r(29, 21, 1, 1, G)
          + r(27, 18, 4, 3, RED) + text(27.5, 20.5, 2.8, '9', FUR))
        anim('.cb-envelope', 'reject', '0%,10%{transform:translateY(-5px);opacity:0}18%,64%{transform:none;opacity:1}76%,100%{transform:translateX(8px);opacity:0}')
        act('0%,12%,100%{transform:none}20%,34%{transform:translateX(2px)}44%,58%{transform:translateX(-2px)}78%,94%{transform:translateX(-1px)}', '0%,18%,56%,94%,100%{transform:none}20%,28%{transform:translateY(1px)}62%,68%{transform:translate(1px,5px)}76%,86%{transform:translate(4px,5px)}', bob)
        break
      case 'W1': // tip bucket -> build -> flag -> wave -> shrug
        beside = g('cb-sandcastle', r(-6, 25, 10, 2, SAND) + g('cb-tower1', r(-4, 22, 6, 3, SAND)) + g('cb-tower2', r(-4, 19, 5, 3, SAND) + r(-4, 18, 1, 1, SAND) + r(0, 18, 1, 1, SAND))
          + g('cb-corner', r(-5, 22, 1, 3, SAND)) + g('cb-flag', r(-2, 15, 1, 4, B) + r(-1, 15, 3, 2, RED))
          + g('cb-wave', r(-6, 25, 9, 2, SKY) + r(-5, 24, 3, 1, BLUE)))
        prop = g('cb-bucket', r(24, 20, 5, 5, BLUE) + r(23, 19, 7, 1, FUR))
        anim('.cb-bucket', 'tip', '0%,12%,100%{transform:none}20%,32%{transform:rotate(-35deg)}40%,92%{transform:translateY(1px)}')
        for (let i = 1; i <= 2; i++) anim(`.cb-tower${i}`, `build${i}`, `0%,${20 + i * 10}%{opacity:0;transform:translateY(2px)}${26 + i * 10}%,100%{opacity:1;transform:none}`)
        anim('.cb-flag', 'flag', '0%,54%{opacity:0;transform:translateY(2px)}60%,100%{opacity:1;transform:none}')
        anim('.cb-wave', 'wave', '0%,66%,100%{transform:translateX(-10px);opacity:0}74%,80%{transform:translateY(-2px);opacity:1}88%,94%{transform:none;opacity:.7}')
        anim('.cb-corner', 'wash', '0%,30%{opacity:0}36%,74%{opacity:1}80%,100%{opacity:0}')
        act(glance, reach, bob)
        anim('.cb-ar', 'shrug', '0%,12%,94%,100%{transform:none}20%,32%{transform:translateY(2px)}40%,52%{transform:translateY(-1px)}84%,90%{transform:translateY(-4px) rotate(-12deg)}')
        break
      case 'W2': // bob -> tug -> fish flips -> hold high
        beside = g('cb-fishing', r(28, 13, 1, 11, B) + r(29, 13, 2, 1, B) + r(30, 14, 1, 10, G)
          + r(24, 26, 8, 1, SKY) + g('cb-float', r(29, 23, 3, 2, RED)))
        prop = g('cb-fish', r(24, 12, 5, 3, SKY) + r(23, 11, 1, 5, BLUE) + r(28, 12, 1, 1, I))
        anim('.cb-float', 'bob', '0%,12%,32%,52%,100%{transform:none}20%,26%,40%,46%{transform:translateY(1px)}60%,68%{transform:translateY(2px)}78%,94%{transform:none}')
        anim('.cb-fish', 'catch', '0%,64%{opacity:0;transform:translateY(10px)}70%{opacity:1;transform:translateY(4px) rotate(-15deg)}78%,94%{opacity:1;transform:none}100%{opacity:0;transform:none}')
        act(glance, '0%,16%,100%{transform:none}20%,28%{transform:translateY(1px)}58%,64%{transform:translateY(3px)}74%,94%{transform:translateY(-4px)}', bob)
        break
      case 'W3': // swoop -> follow -> gust -> step
        beside = g('cb-kite', g('cb-kite-sail', r(26, 8, 1, 1, RED) + r(25, 9, 3, 1, RED) + r(24, 10, 5, 1, RED) + r(23, 11, 7, 1, Y) + r(24, 12, 5, 1, Y) + r(25, 13, 3, 1, Y) + r(26, 14, 1, 1, Y) + r(26, 8, 1, 7, B))
          + g('cb-kite-string', r(26, 15, 1, 4, G) + r(25, 19, 1, 3, G) + r(24, 22, 1, 2, G)))
        anim('.cb-kite-sail', 'swoop', '0%,10%,100%{transform:none}20%,30%{transform:translate(-2px,2px) rotate(-10deg)}42%,54%{transform:translate(1px,1px) rotate(8deg)}74%,88%{transform:translate(1px,-2px) rotate(12deg)}')
        anim('.cb-kite-string', 'taut', '0%,60%,100%{transform:none}72%,90%{transform:translateX(1px)}')
        act('0%,10%,100%{transform:none}20%,30%{transform:translate(1px,-1px)}42%,54%{transform:translate(2px,-1px)}74%,90%{transform:translate(2px,-2px)}', reach, bob)
        anim('.cb-all', 'gust', '0%,64%,100%{transform:none}68%{transform:translate(-1px,1px)}76%,92%{transform:translateX(2px)}')
        anim('.cb-lb', 'step', '0%,68%,84%,100%{transform:none}74%,80%{transform:translateY(-1px)}')
        break
      case 'W4': // bounce three times -> eyes up -> catch
        prop = g('cb-ball', r(25, 16, 5, 5, FUR) + r(25, 17, 2, 3, RED) + r(28, 16, 2, 2, BLUE) + r(27, 19, 2, 2, Y))
        anim('.cb-ball', 'bounce', '0%,10%,30%,50%,100%{transform:none}18%,24%{transform:translateY(-3px)}38%,44%{transform:translateY(-4px)}60%,70%{transform:translateY(-8px)}82%,94%{transform:translate(-2px,-1px)}')
        act('0%,10%,30%,50%,100%{transform:none}18%,24%,38%,44%{transform:translate(1px,-1px)}60%,72%{transform:translate(1px,-2px)}82%,94%{transform:translateX(1px)}', '0%,12%,32%,52%,100%{transform:none}18%,24%,38%,44%{transform:translateY(-2px)}60%,70%{transform:translateY(-4px)}82%,94%{transform:translate(1px,1px)}', bob)
        break
      case 'W5': // sleep -> ring -> silence -> sleep
        beside = g('cb-sleep-alarm', clock(24, 20))
        prop = g('cb-blanket', r(7, 17, 16, 6, BLUE) + r(8, 17, 14, 1, FUR)) + g('cb-sleep-z', text(3, 11, 4, 'z', G) + text(0, 15, 3, 'z', G))
        css += '.cb-sleep-alarm{transform-origin:50% 100%}'
        anim('.cb-sleep-alarm', 'ring', '0%,30%,52%,100%{transform:none}34%,40%{transform:rotate(-8deg)}44%,50%{transform:rotate(8deg)}')
        anim('.cb-sleep-z', 'sleep', '0%,24%,74%,100%{opacity:1}30%,66%{opacity:0}')
        act('0%,24%,76%,100%{transform:scaleY(.2)}32%,44%{transform:scaleY(.8)}54%,64%{transform:translateX(2px) scaleY(.5)}', '0%,28%,76%,100%{transform:none}32%{transform:translateY(-1px)}46%,58%{transform:translate(3px,7px)}64%,70%{transform:translateY(2px)}', '0%,22%,72%,100%{transform:none}30%,40%{transform:translateY(1px)}54%,64%{transform:translateX(1px)}80%,92%{transform:translateY(1px)}')
        css += '@media (prefers-reduced-motion:reduce){.cb-authored .cb-ey{transform:scaleY(.2)}}'
        break
      case 'W6': // mash -> stars -> fist pump
        beside = g('cb-game', r(24, 16, 7, 8, I) + r(25, 17, 5, 4, BLUE) + r(26, 24, 3, 1, G) + r(28, 22, 2, 1, RED)
          + g('cb-game-stars', r(26, 18, 1, 3, Y) + r(25, 19, 3, 1, Y) + r(29, 18, 1, 1, Y)))
        anim('.cb-game-stars', 'win', '0%,64%{opacity:0}72%,100%{opacity:1}')
        anim('.cb-game', 'flash', '0%,66%,80%,100%{opacity:1}70%{opacity:.4}74%{opacity:1}')
        act(glance, '0%,14%,100%{transform:none}20%,28%,38%,46%,56%,64%{transform:translate(3px,6px)}32%,50%{transform:translate(2px,4px)}78%,92%{transform:translateY(-4px)}', bob)
        break
      case 'S1': // iron twice -> steam -> shirt up -> sigh
        beside = g('cb-ironing', r(0, 24, 30, 1, SAND) + r(2, 25, 1, 2, G) + r(28, 25, 1, 2, G)
          + g('cb-shirt', r(24, 18, 5, 6, FUR) + r(23, 17, 2, 3, FUR) + r(28, 17, 2, 3, FUR) + r(22, 18, 1, 2, FUR) + r(30, 18, 1, 2, FUR))
          + g('cb-iron', r(22, 22, 7, 2, BLUE) + r(24, 20, 3, 2, G)) + g('cb-steam', puff(25, 18) + puff(28, 16)))
        anim('.cb-iron', 'press', '0%,12%,100%{transform:none}20%,28%{transform:translateX(-4px)}36%,44%{transform:none}52%,60%{transform:translateX(-4px)}68%,100%{transform:none}')
        anim('.cb-steam', 'steam', '0%,60%,82%,100%{opacity:0;transform:none}66%,74%{opacity:1;transform:translateY(-1px)}')
        anim('.cb-shirt', 'lift', '0%,76%,100%{transform:none}82%,94%{transform:translateY(-5px)}')
        act(glance, reach, '0%,12%,36%,64%,100%{transform:none}20%,28%,52%,60%{transform:translateX(-1px)}82%,90%{transform:translateY(-1px)}94%,99%{transform:translateY(1px)}')
        prop = g('cb-s14-sigh', puff(23, 17))
        anim('.cb-s14-sigh', 'sigh', '0%,88%,100%{opacity:0;transform:none}92%,97%{opacity:1;transform:translateX(2px)}')
        break
      case 'S2': // one, two, three -> all ring -> wince
        beside = g('cb-alarm-stack', g('cb-alarm1', clock(-5, 19, 8)) + g('cb-alarm2', clock(-4, 13, 7)) + g('cb-alarm3', clock(-3, 8, 5)))
        for (let i = 1; i <= 3; i++) anim(`.cb-alarm${i}`, `stack${i}`, `0%,${i * 18 - 8}%{opacity:0;transform:translateY(-2px)}${i * 18}%,100%{opacity:1;transform:none}`)
        css += '.cb-alarm-stack{transform-origin:50% 50%}'
        anim('.cb-alarm-stack', 'ring', '0%,66%,80%,100%{transform:none}70%{transform:rotate(-4deg)}74%{transform:rotate(4deg)}78%{transform:rotate(-2deg)}')
        act('0%,12%,100%{transform:none}18%,30%{transform:translateX(-2px)}36%,48%{transform:translate(-2px,-1px)}54%,64%{transform:translate(-2px,-2px)}78%,94%{transform:scaleY(.35)}', reach, tired)
        break
      case 'S3': // 3 -> 12 -> 47 -> widen -> slow close
        beside = g('cb-inbox', laptop + g('cb-inbox-badge', r(24, 17, 7, 4, RED)
          + g('cb-inbox-old cb-count3', text(26, 20.2, 3.2, '3', FUR)) + g('cb-inbox-old cb-count12', text(24.5, 20.2, 3.2, '12', FUR))
          + g('cb-count47', text(24.5, 20.2, 3.2, '47', FUR))))
        css += '.cb-lid{transform-origin:50% 100%}.cb-inbox-old{opacity:0}'
        anim('.cb-count3', 'three', '0%,26%{opacity:1}32%,100%{opacity:0}', 'steps(1)')
        anim('.cb-count12', 'twelve', '0%,26%{opacity:0}32%,50%{opacity:1}56%,100%{opacity:0}', 'steps(1)')
        anim('.cb-count47', 'many', '0%,50%{opacity:0}56%,100%{opacity:1}', 'steps(1)')
        anim('.cb-lid', 'close', '0%,68%{transform:scaleY(1)}88%,100%{transform:scaleY(.12)}')
        anim('.cb-inbox-badge', 'hide', '0%,76%{opacity:1}88%,100%{opacity:0}')
        act('0%,12%,100%{transform:none}18%,28%{transform:translateX(1px)}34%,48%{transform:translateX(2px)}58%,74%{transform:translateX(2px) scaleY(1.5)}88%,96%{transform:scaleY(.5)}', reach, tired)
        break
      case 'S4': // drain -> red blink -> poke -> still red
        beside = g('cb-battery', r(24, 19, 7, 5, I) + r(26, 18, 3, 1, G) + r(25, 20, 5, 3, FUR)
          + g('cb-red-bar', r(25, 22, 5, 1, RED)) + g('cb-charge2', r(25, 21, 5, 1, GREEN)) + g('cb-charge3', r(25, 20, 5, 1, GREEN)))
        css += '.cb-charge2,.cb-charge3{opacity:0}'
        anim('.cb-charge3', 'drain3', '0%,18%{opacity:1}24%,100%{opacity:0}', 'steps(1)')
        anim('.cb-charge2', 'drain2', '0%,38%{opacity:1}44%,100%{opacity:0}', 'steps(1)')
        anim('.cb-red-bar', 'blink', '0%,48%,60%,74%,88%,100%{opacity:1}54%{opacity:.2}68%{opacity:.2}82%{opacity:.2}')
        act('0%,12%,100%{transform:none}20%,32%{transform:translateX(1px)}46%,58%{transform:translateX(2px)}80%,94%{transform:scaleY(.5)}', '0%,16%,58%,92%,100%{transform:none}22%,30%{transform:translateY(1px)}64%,70%{transform:translate(3px,6px)}78%,86%{transform:translate(1px,4px)}', tired)
        break
      case 'S5': // fill -> shut -> pat -> moon
        beside = g('cb-lunchbox', r(24, 22, 7, 4, BLUE) + g('cb-lunch-lid', r(24, 21, 7, 1, FUR)) + g('cb-lunch-item', r(26, 19, 3, 2, Y))
          + g('cb-lunch-moon', r(-4, 10, 1, 3, Y) + r(-3, 9, 2, 1, Y) + r(-3, 13, 2, 1, Y)))
        anim('.cb-lunch-item', 'pack', '0%,12%{transform:translateY(-5px)}24%,100%{transform:translateY(4px)}')
        anim('.cb-lunch-lid', 'shut', '0%,34%{transform:translateY(-4px)}44%,100%{transform:none}')
        act('0%,12%,100%{transform:none}20%,34%{transform:translateX(2px)}48%,62%{transform:translate(2px,1px)}78%,94%{transform:translate(-2px,-2px)}', '0%,16%,90%,100%{transform:none}20%,28%{transform:translateY(1px)}48%,54%{transform:translate(3px,6px)}60%,66%{transform:translate(2px,4px)}78%,86%{transform:translateY(1px)}', tired)
        break
      case 'S6': // MON arrives -> blanket up -> peek -> MON stays
        beside = g('cb-monday', text(-5.7, 19, 3.8, 'MON', BLUE))
        prop = g('cb-hide-blanket', r(7, 12, 16, 9, BLUE) + r(8, 12, 14, 1, FUR))
        anim('.cb-monday', 'arrive', '0%,10%{transform:translateX(-9px);opacity:0}32%,100%{transform:none;opacity:1}')
        anim('.cb-hide-blanket', 'hide', '0%,32%,100%{transform:translateY(6px)}44%,62%{transform:none}72%,84%{transform:translateY(3px)}92%,98%{transform:none}')
        act('0%,12%,100%{transform:none}20%,32%{transform:translateX(-2px)}44%,62%{transform:scaleY(.2)}72%,84%{transform:translateX(-2px)}92%,98%{transform:scaleY(.2)}', '0%,16%,100%{transform:none}22%,30%{transform:translateY(1px)}44%,62%{transform:translate(-2px,-2px)}72%,84%{transform:translate(-1px,1px)}92%,98%{transform:translate(-2px,-2px)}', tired)
        css += '@media (prefers-reduced-motion:reduce){.cb-authored .cb-hide-blanket{transform:translateY(3px)}}'
        break
    }
    return { key, prop, beside, css }
  }
  return calendarSceneArt;
})();

// ---- art (hooks/art.ts) ----
// The crab from Claude's new-session screen, drawn on the 30×28 grid of _shared/crab.ts (crabBody), with
// one prop and one CSS motion per mood. Pure CSS, run by the compositor: no redraws while it plays.
// Approved in two previews on 11 Oct 2026 (9 base states + 14 extras). Every motion eases at the screen
// rate (Praj, 12 Oct: "butter smooth"); only the typing cursor blinks hard, like a real one. Classes carry
// a cb- prefix so they never meet the handoff crab's `.run` rules if a surface inlines both.


const O = '#D97757', I = '#1F1E1D', G = '#8E929A', B = '#7A4A26', Y = '#F5C542', CREAM = '#E8DCC8', DIM = '#9A9890'
const r = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`
const g = (cls, body) => `<g class="${cls}">${body}</g>`

const CSS = `<style>
.cb g{transform-box:fill-box}
.cb g.cb-vb{transform-box:view-box}.cb-launch.cb-l2{animation-delay:5s}
@keyframes cb-bob{50%{transform:translateY(1px)}}@keyframes cb-st{50%{transform:translateY(-1px)}}
@keyframes cb-bl{50%{opacity:.15}}@keyframes cb-blink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
.cb-walk .cb-la{animation:cb-st .4s ease-in-out infinite}.cb-walk .cb-lb{animation:cb-st .4s ease-in-out infinite -.2s}
.cb-idle .cb-bd{animation:cb-bob 2s ease-in-out infinite}
.cb-idle .cb-ey{transform-origin:50% 50%;animation:cb-blink 4s infinite,cb-sqz 30s infinite}
.cb-idle .cb-mo{transform-origin:50% 0;transform:scaleY(0);animation:cb-yawn 30s infinite}
.cb-idle .cb-ar{animation:cb-hi 30s ease-in-out infinite}.cb-idle .cb-all{animation:cb-side 30s infinite}
@keyframes cb-yawn{0%,8%,16%,100%{transform:scaleY(0)}10%,14%{transform:scaleY(1)}}@keyframes cb-sqz{10%,14%{transform:scaleY(.4)}}
@keyframes cb-hi{0%,40%,42%,44%,46%,100%{transform:translateY(0)}41%,43%,45%{transform:translateY(-4px)}}
@keyframes cb-side{0%,70%,82%,100%{transform:translateX(0)}74%{transform:translateX(-2px)}78%{transform:translateX(-4px)}}
.cb-think .cb-ey{animation:cb-look 2s ease-in-out infinite}.cb-think .cb-all{transform-origin:50% 100%;animation:cb-sway 2s ease-in-out infinite}
@keyframes cb-look{30%{transform:translateX(-1px)}60%{transform:translateX(1px)}}@keyframes cb-sway{50%{transform:rotate(-4deg)}}
.cb-read .cb-ey{animation:cb-scan 1.2s ease-in-out infinite}.cb-read .cb-pr{animation:cb-mag 1.2s ease-in-out infinite}
@keyframes cb-scan{50%{transform:translateX(1px)}}@keyframes cb-mag{50%{transform:translate(-2px,1px)}}
.cb-build .cb-ey{transform:translateX(-1px)}.cb-build .cb-rl{animation:cb-rl 4s linear infinite}.cb-build .cb-rl g{animation:cb-scan .6s ease-in-out infinite}
.cb-build .cb-hm{animation:cb-hm 4s linear infinite}.cb-build .cb-hm g{transform-origin:50% 100%;animation:cb-swing 4s ease-in-out infinite}
.cb-build .cb-b1{animation:cb-b1 4s linear infinite}.cb-build .cb-b2{animation:cb-b2 4s linear infinite}.cb-build .cb-b3{animation:cb-b3 4s linear infinite}
.cb-build .cb-du{animation:cb-du 4s linear infinite}
.cb-saw .cb-ey,.cb-type .cb-ey,.cb-paint .cb-ey,.cb-gear .cb-ey{transform:translateX(-1px)}
.cb-saw .cb-sw{animation:cb-saw .5s ease-in-out infinite}@keyframes cb-saw{50%{transform:translateX(-2px)}}
.cb-saw .cb-sd{animation:cb-fall 1s ease-in infinite}.cb-saw .cb-sd2{animation:cb-fall 1s ease-in infinite -.5s}
@keyframes cb-fall{0%{transform:translateY(0);opacity:1}100%{transform:translateY(5px);opacity:0}}
.cb-type .cb-ar{animation:cb-st .25s ease-in-out infinite}.cb-type .cb-cu{animation:cb-bl .8s steps(1) infinite}
.cb-type .cb-l1{animation:cb-b1 3s linear infinite}.cb-type .cb-l2{animation:cb-b2 3s linear infinite}.cb-type .cb-l3{animation:cb-b3 3s linear infinite}
.cb-paint .cb-pf{transform-origin:50% 100%;animation:cb-coat 6s linear infinite}@keyframes cb-coat{0%{transform:scaleY(0)}85%,100%{transform:scaleY(1)}}
.cb-paint .cb-ro{animation:cb-roll 1.2s ease-in-out infinite}@keyframes cb-roll{50%{transform:translateY(-6px)}}
.cb-gear .cb-g1{transform-origin:50% 50%;animation:cb-spin 1.2s linear infinite}.cb-gear .cb-g2{transform-origin:50% 50%;animation:cb-spin 1.2s linear infinite reverse}
.cb-gear .cb-bd{animation:cb-bob .6s ease-in-out infinite}
@keyframes cb-rl{0%,22%{opacity:1}25%,100%{opacity:0}}@keyframes cb-hm{0%,22%{opacity:0}25%,90%{opacity:1}92%,100%{opacity:0}}
@keyframes cb-swing{0%{transform:rotate(10deg)}33%{transform:rotate(-118deg)}40%{transform:rotate(10deg)}53%{transform:rotate(-118deg)}60%{transform:rotate(10deg)}73%{transform:rotate(-118deg)}80%,100%{transform:rotate(10deg)}}
@keyframes cb-b1{0%,38%{opacity:0}40%,100%{opacity:1}}@keyframes cb-b2{0%,58%{opacity:0}60%,100%{opacity:1}}@keyframes cb-b3{0%,78%{opacity:0}80%,100%{opacity:1}}
@keyframes cb-du{0%,31%,36%,51%,56%,71%,76%,100%{opacity:0}33%,53%,73%{opacity:1}}
.cb-test .cb-ar,.cb-testp .cb-ar,.cb-testf .cb-ar{animation:cb-arm 1s ease-in-out infinite}@keyframes cb-arm{50%{transform:translateY(-3px)}}
.cb-testp .cb-pr,.cb-testf .cb-pr{animation:cb-bl .5s ease-in-out 3}
.cb-debug .cb-all{animation:cb-jit .25s ease-in-out infinite}.cb-debug .cb-pr{animation:cb-bl .5s ease-in-out infinite}
@keyframes cb-jit{25%{transform:translateX(-1px)}75%{transform:translateX(1px)}}
.cb-done .cb-all{animation:cb-jump .8s cubic-bezier(.3,.7,.4,1) 2}.cb-done .cb-ar{transform:translateY(-4px)}
@keyframes cb-jump{0%,100%{transform:translateY(0)}40%{transform:translateY(-5px)}}
.cb-doze{opacity:.55}.cb-doze .cb-bd,.cb-night .cb-all{animation:cb-bob 4s ease-in-out infinite}
.cb-z{font:7px sans-serif;fill:#9A9890;animation:cb-zz 3s ease-out infinite}
@keyframes cb-zz{0%{opacity:0;transform:translate(0,0)}30%{opacity:1}100%{opacity:0;transform:translate(4px,-7px)}}
.cb-web .cb-dot{animation:cb-bl .6s ease-in-out infinite}.cb-web .cb-wv{animation:cb-bl 1.2s ease-in-out infinite -.3s}
.cb-sub .cb-mini{animation:cb-trot 2.4s ease-in-out infinite}@keyframes cb-trot{50%{transform:translateX(-4px)}}
.cb-codex .cb-pr{animation:cb-hand 1.8s ease-in infinite}
@keyframes cb-hand{0%,20%{transform:translate(0,0);opacity:1}70%{transform:translate(7px,-3px);opacity:0}100%{opacity:0}}
.cb-git .cb-fl{transform-origin:0 50%;animation:cb-wave .5s ease-in-out infinite}@keyframes cb-wave{50%{transform:skewY(-14deg) scaleX(.85)}}
.cb-inst .cb-all{animation:cb-bob .4s ease-in-out infinite}
.cb-ask .cb-pr{animation:cb-bl 1s ease-in-out infinite}.cb-ask .cb-ar{animation:cb-up .5s ease-in-out infinite}@keyframes cb-up{50%{transform:translateY(-4px)}}
.cb-long .cb-pr{animation:cb-drip 1.3s ease-in infinite}@keyframes cb-drip{0%{transform:translateY(0);opacity:1}100%{transform:translateY(6px);opacity:0}}
.cb-comp .cb-all{transform-origin:50% 100%;animation:cb-sq 1.4s ease-in-out infinite}@keyframes cb-sq{50%{transform:scale(1.18,.68)}}
.cb-dizzy .cb-pr{transform-origin:50% 50%;animation:cb-spin 1.2s linear infinite}.cb-dizzy .cb-all{transform-origin:50% 100%;animation:cb-sw 1.2s ease-in-out infinite}
@keyframes cb-spin{to{transform:rotate(360deg)}}@keyframes cb-sw{25%{transform:rotate(-6deg)}75%{transform:rotate(6deg)}}
.cb-fixed .cb-pr rect{animation:cb-cf 1.4s linear infinite}.cb-fixed .cb-pr rect:nth-child(2){animation-delay:-.4s}
.cb-fixed .cb-pr rect:nth-child(3){animation-delay:-.9s}.cb-fixed .cb-pr rect:nth-child(4){animation-delay:-.6s}
.cb-fixed .cb-all{animation:cb-jump .8s ease-out infinite}
@keyframes cb-cf{0%{transform:translateY(-6px);opacity:1}100%{transform:translateY(8px);opacity:0}}
.cb-night .cb-moon{animation:cb-bl 3s ease-in-out infinite}
.cb-browse .cb-motion{animation:cb-browse-move 2s ease-in-out infinite}@keyframes cb-browse-move{50%{transform:translate(-1px,-1px)}}
.cb-mcp .cb-motion{animation:cb-mcp-move 2s ease-in-out infinite}@keyframes cb-mcp-move{50%{transform:translate(-1px,-1px)}}
.cb-plan .cb-motion{animation:cb-plan-move 2s ease-in-out infinite}@keyframes cb-plan-move{50%{transform:translate(-1px,-1px)}}
.cb-skill .cb-motion{animation:cb-skill-move 2s ease-in-out infinite}@keyframes cb-skill-move{50%{transform:translate(-1px,-1px)}}
.cb-sync .cb-motion{animation:cb-sync-move 2s ease-in-out infinite}@keyframes cb-sync-move{50%{transform:translate(-1px,-1px)}}
.cb-ship .cb-motion{animation:cb-ship-move 2s ease-in-out infinite}@keyframes cb-ship-move{50%{transform:translate(-1px,-1px)}}
/* Three more takes a mood (Praj, 12 Oct), class cb-MOODn; take 0 is the mood class above. */
.cb-idle1 .cb-bd{animation:cb-bob 2s ease-in-out infinite}.cb-idle1 .cb-n1{animation:cb-zz 2.4s ease-out infinite}.cb-idle1 .cb-n2{animation:cb-zz 2.4s ease-out infinite -1.2s}
.cb-idle2 .cb-bd{transform-origin:50% 100%;animation:cb-tall 4s ease-in-out infinite}.cb-idle2 .cb-ey{transform-origin:50% 50%;animation:cb-squint 4s ease-in-out infinite}.cb-idle2 .cb-ar{animation:cb-reach 4s ease-in-out infinite}
@keyframes cb-tall{40%,60%{transform:scaleY(1.12)}}@keyframes cb-squint{40%,60%{transform:scaleY(.3)}}@keyframes cb-reach{40%,60%{transform:translateY(-6px)}}
.cb-idle3 .cb-bf{animation:cb-fly 4s ease-in-out infinite}.cb-idle3 .cb-wg{transform-origin:50% 50%;animation:cb-flap .3s ease-in-out infinite}.cb-idle3 .cb-ey{animation:cb-look 4s ease-in-out infinite}
@keyframes cb-fly{0%,100%{transform:translate(0,0)}25%{transform:translate(3px,-3px)}50%{transform:translate(6px,1px)}75%{transform:translate(2px,3px)}}@keyframes cb-flap{50%{transform:scaleX(.3)}}
.cb-think1 .cb-pr{animation:cb-glow 2s ease-in-out infinite}.cb-think1 .cb-ey{transform:translateY(-1px)}@keyframes cb-glow{0%,100%{opacity:.25}50%{opacity:1}}
.cb-think2 .cb-ar{animation:cb-tap 1s ease-in-out infinite}.cb-think2 .cb-ey{transform:translate(-1px,-1px)}
.cb-think2 .cb-d1{animation:cb-bl 1.5s ease-in-out infinite}.cb-think2 .cb-d2{animation:cb-bl 1.5s ease-in-out infinite -.5s}.cb-think2 .cb-d3{animation:cb-bl 1.5s ease-in-out infinite -1s}
@keyframes cb-tap{0%,100%{transform:translate(0,0)}30%,50%{transform:translate(-3px,-2px)}40%{transform:translate(-3px,-3px)}}
.cb-think3 .cb-all{animation:cb-pace 4s ease-in-out infinite}@keyframes cb-pace{0%,100%{transform:translateX(0)}50%{transform:translateX(-5px)}}
.cb-read1 .cb-ey{transform:translate(-1px,1px)}.cb-read1 .cb-pg{transform-origin:0 50%;animation:cb-flip 2s ease-in-out infinite}@keyframes cb-flip{0%,40%{transform:scaleX(1)}60%,100%{transform:scaleX(-1)}}
.cb-read2 .cb-sc{transform-origin:50% 0;animation:cb-unroll 3s ease-out infinite}.cb-read2 .cb-ey{animation:cb-down 3s ease-in-out infinite}
@keyframes cb-unroll{0%{transform:scaleY(.1)}70%,100%{transform:scaleY(1)}}@keyframes cb-down{0%{transform:translateY(-1px)}70%,100%{transform:translateY(1px)}}
.cb-read3 .cb-bd{animation:cb-bob 1.6s ease-in-out infinite}.cb-read3 .cb-ey{animation:cb-scan 1.2s ease-in-out infinite}.cb-read3 .cb-hl{animation:cb-hl 2.4s ease-in-out infinite}
@keyframes cb-hl{0%{transform:translateY(0)}33%{transform:translateY(2px)}66%,100%{transform:translateY(4px)}}
.cb-test1 .cb-ey{transform:translateX(-1px)}.cb-test1 .cb-bu1{animation:cb-rise 1.4s ease-in infinite}.cb-test1 .cb-bu2{animation:cb-rise 1.4s ease-in infinite -.7s}
@keyframes cb-rise{0%{transform:translateY(0);opacity:1}100%{transform:translateY(-9px);opacity:0}}
.cb-test2 .cb-ar{animation:cb-arm 1s ease-in-out infinite}.cb-test2 .cb-ey{transform:translateX(-1px)}
.cb-test2 .cb-k1{animation:cb-b1 3s linear infinite}.cb-test2 .cb-k2{animation:cb-b2 3s linear infinite}.cb-test2 .cb-k3{animation:cb-b3 3s linear infinite}
.cb-test3 .cb-hd{transform-origin:50% 100%;animation:cb-spin 2s linear infinite}.cb-test3 .cb-la{animation:cb-st .5s ease-in-out infinite}
.cb-testp1 .cb-tk{transform-origin:50% 50%;animation:cb-pop 1.6s ease-out infinite}.cb-testp1 .cb-all{animation:cb-jump .8s cubic-bezier(.3,.7,.4,1) infinite}
@keyframes cb-pop{0%{transform:scale(0)}40%{transform:scale(1.2)}60%,100%{transform:scale(1)}}
.cb-testp2 .cb-gl{animation:cb-glow 1s ease-in-out infinite}.cb-testp2 .cb-bd{animation:cb-bob .5s ease-in-out infinite}
.cb-testp3 .cb-pr{transform-origin:50% 50%;animation:cb-twinkle 1.2s ease-in-out infinite}@keyframes cb-twinkle{50%{transform:scale(1.25) rotate(15deg)}}
.cb-testf1 .cb-rd{animation:cb-glow 1s ease-in-out infinite}.cb-testf1 .cb-ey{transform:translateY(1px)}
.cb-testf2 .cb-bd{animation:cb-bob 3s ease-in-out infinite}.cb-testf2 .cb-ey{transform:translateY(1px)}
.cb-testf2 .cb-r1{animation:cb-fall .8s ease-in infinite}.cb-testf2 .cb-r2{animation:cb-fall .8s ease-in infinite -.3s}.cb-testf2 .cb-r3{animation:cb-fall .8s ease-in infinite -.55s}
.cb-testf3 .cb-bd{animation:cb-jit .6s ease-in-out infinite}.cb-testf3 .cb-x{animation:cb-bl 1s ease-in-out infinite}
.cb-debug1 .cb-bug{animation:cb-crawl 2s ease-in-out infinite}.cb-debug1 .cb-ey{animation:cb-crawl2 2s ease-in-out infinite}.cb-debug1 .cb-ar{animation:cb-up 1s ease-in-out infinite}
@keyframes cb-crawl{0%,100%{transform:translateX(0)}50%{transform:translateX(5px)}}@keyframes cb-crawl2{0%,100%{transform:translateX(-1px)}50%{transform:translateX(0)}}
.cb-debug2 .cb-pr{transform-origin:50% 100%;animation:cb-turn .6s ease-in-out infinite}.cb-debug2 .cb-ey{transform:translateX(1px)}@keyframes cb-turn{50%{transform:rotate(-40deg)}}
.cb-debug3 .cb-mg{animation:cb-search 2.4s ease-in-out infinite}.cb-debug3 .cb-ey{animation:cb-look 2.4s ease-in-out infinite}
@keyframes cb-search{0%,100%{transform:translate(0,0)}33%{transform:translate(3px,-2px)}66%{transform:translate(1px,2px)}}
.cb-dizzy1 .cb-ey rect{transform-box:fill-box;animation:cb-circ .6s linear infinite}.cb-dizzy1 .cb-ey rect+rect{animation-delay:-.3s}
.cb-dizzy1 .cb-all{transform-origin:50% 100%;animation:cb-sw 1.6s ease-in-out infinite}
@keyframes cb-circ{0%,100%{transform:translate(0,0)}25%{transform:translate(1px,-1px)}50%{transform:translate(0,-2px)}75%{transform:translate(-1px,-1px)}}
.cb-dizzy2 .cb-bi1{animation:cb-orbit 1.6s linear infinite}.cb-dizzy2 .cb-bi2{animation:cb-orbit 1.6s linear infinite -.8s}.cb-dizzy2 .cb-all{transform-origin:50% 100%;animation:cb-sw 2s ease-in-out infinite}
@keyframes cb-orbit{0%,100%{transform:translate(-7px,0)}25%{transform:translate(0,-3px)}50%{transform:translate(7px,0)}75%{transform:translate(0,2px)}}
.cb-dizzy3 .cb-all{transform-origin:50% 100%;animation:cb-tip 2.4s ease-in-out infinite}.cb-dizzy3 .cb-pr{transform-origin:50% 50%;animation:cb-spin 1s linear infinite}
@keyframes cb-tip{0%,100%{transform:rotate(0)}40%,55%{transform:rotate(18deg)}70%{transform:rotate(-5deg)}}
.cb-fixed1 .cb-all{animation:cb-jump .8s ease-out infinite}.cb-fixed1 .cb-s1{animation:cb-burst 1.2s ease-out infinite}
.cb-fixed1 .cb-s2{animation:cb-burst 1.2s ease-out infinite -.4s}.cb-fixed1 .cb-s3{animation:cb-burst 1.2s ease-out infinite -.8s}
@keyframes cb-burst{0%{transform:translateY(4px) scaleY(.2);opacity:0}30%{opacity:1}100%{transform:translateY(-3px) scaleY(1);opacity:0}}
.cb-fixed2 .cb-fw,.cb-fixed2 .cb-fw2{transform-origin:50% 50%;animation:cb-fw 1.4s ease-out infinite}.cb-fixed2 .cb-fw2{animation-delay:-.7s}.cb-fixed2 .cb-ey{transform:translateY(-1px)}
@keyframes cb-fw{0%{transform:scale(.1);opacity:1}70%{opacity:1}100%{transform:scale(1.2);opacity:0}}
.cb-fixed3 .cb-ar,.cb-fixed3 .cb-pr{animation:cb-up 1s ease-in-out infinite}.cb-fixed3 .cb-sp{animation:cb-bl .6s ease-in-out infinite}
.cb-done1 .cb-fg{transform-origin:0 50%;animation:cb-wave .6s ease-in-out infinite}.cb-done1 .cb-bd{animation:cb-bob .8s ease-in-out infinite}
.cb-done2 .cb-all{transform-origin:50% 100%;animation:cb-dance .8s ease-in-out infinite}.cb-done2 .cb-ar{animation:cb-up .4s ease-in-out infinite}
@keyframes cb-dance{25%{transform:translateX(-2px) rotate(-5deg)}75%{transform:translateX(2px) rotate(5deg)}}
.cb-done3 .cb-all{transform-origin:50% 100%;animation:cb-bow 2s ease-in-out infinite}.cb-done3 .cb-pr{animation:cb-bl .8s ease-in-out infinite}
@keyframes cb-bow{0%,20%,80%,100%{transform:scale(1,1)}40%,60%{transform:scale(1.06,.85)}}
.cb-doze1,.cb-doze2,.cb-doze3{opacity:.55}
.cb-doze1 .cb-bd{animation:cb-bob 4s ease-in-out infinite}.cb-doze1 .cb-bb{transform-origin:0 0;animation:cb-bub 3s ease-in infinite}
@keyframes cb-bub{0%{transform:scale(.3);opacity:1}80%{transform:scale(1.8);opacity:1}85%,100%{transform:scale(2);opacity:0}}
.cb-doze2 .cb-bd{transform-origin:50% 100%;animation:cb-breathe 3s ease-in-out infinite}@keyframes cb-breathe{50%{transform:scaleY(1.06)}}
.cb-doze3 .cb-bd{animation:cb-bob 4s ease-in-out infinite}.cb-doze3 .cb-sh{animation:cb-hop 2.4s linear infinite}
@keyframes cb-hop{0%{transform:translate(-2px,6px);opacity:0}15%{opacity:1}50%{transform:translate(3px,-1px)}85%{opacity:1}100%{transform:translate(8px,6px);opacity:0}}
.cb-night1 .cb-all,.cb-night2 .cb-all,.cb-night3 .cb-all{animation:cb-bob 4s ease-in-out infinite}
.cb-night1 .cb-ln{animation:cb-flick 1.2s ease-in-out infinite}@keyframes cb-flick{0%,100%{opacity:1}30%{opacity:.6}50%{opacity:.9}70%{opacity:.5}}
.cb-night2 .cb-ey{transform:translate(-1px,-1px)}.cb-night2 .cb-t1{animation:cb-bl 1.6s ease-in-out infinite}
.cb-night2 .cb-t2{animation:cb-bl 1.6s ease-in-out infinite -.5s}.cb-night2 .cb-t3{animation:cb-bl 1.6s ease-in-out infinite -1.1s}
.cb-night3 .cb-ss{animation:cb-shoot 3s ease-in infinite}.cb-night3 .cb-ey{animation:cb-look 3s ease-in-out infinite}
@keyframes cb-shoot{0%{transform:translate(0,0);opacity:0}10%{opacity:1}60%{transform:translate(-26px,8px);opacity:0}100%{opacity:0}}
.cb-web1 .cb-p1{animation:cb-glow 1.8s ease-in-out infinite}.cb-web1 .cb-p2{animation:cb-glow 1.8s ease-in-out infinite -.6s}
.cb-web1 .cb-p3{animation:cb-glow 1.8s ease-in-out infinite -1.2s}.cb-web1 .cb-ey{transform:translateX(-1px)}
.cb-web2 .cb-all{transform-origin:50% 100%;animation:cb-surf 1.6s ease-in-out infinite}.cb-web2 .cb-wa{animation:cb-trot 1.6s ease-in-out infinite}
@keyframes cb-surf{0%,100%{transform:rotate(-4deg) translateY(0)}50%{transform:rotate(4deg) translateY(-2px)}}
.cb-web3 .cb-a1{animation:cb-glow 1.2s ease-in-out infinite}.cb-web3 .cb-a2{animation:cb-glow 1.2s ease-in-out infinite -.4s}
.cb-sub1 .cb-mini{animation:cb-trot 2.4s ease-in-out infinite}
.cb-sub2 .cb-mini{animation:cb-bob .8s ease-in-out infinite}.cb-sub2 .cb-s1{animation:cb-glow 1s ease-in-out infinite}.cb-sub2 .cb-s2{animation:cb-glow 1s ease-in-out infinite -.5s}
.cb-sub3 .cb-m1{animation:cb-hop2 .6s ease-in-out infinite}.cb-sub3 .cb-m2{animation:cb-hop2 .6s ease-in-out infinite -.3s}.cb-sub3 .cb-ar{animation:cb-up .6s ease-in-out infinite}
@keyframes cb-hop2{50%{transform:translateY(-3px)}}
.cb-codex1 .cb-ey{transform:translateX(1px)}.cb-codex1 .cb-tk{transform-origin:50% 0;animation:cb-talk .3s ease-in-out infinite}
.cb-codex1 .cb-w1{animation:cb-glow 1s ease-in-out infinite}.cb-codex1 .cb-w2{animation:cb-glow 1s ease-in-out infinite -.5s}@keyframes cb-talk{50%{transform:scaleY(.2)}}
.cb-codex2 .cb-pc{animation:cb-pass 1.6s ease-in-out infinite}.cb-codex2 .cb-re{animation:cb-bl 2s ease-in-out infinite}@keyframes cb-pass{0%,100%{transform:translateX(0)}50%{transform:translateX(-4px)}}
.cb-codex3 .cb-q1{animation:cb-alt 2.4s linear infinite}.cb-codex3 .cb-q2{animation:cb-alt 2.4s linear infinite -1.2s}@keyframes cb-alt{0%,45%{opacity:1}50%,100%{opacity:0}}
.cb-git1 .cb-rk{animation:cb-launch 2.4s ease-in infinite}.cb-git1 .cb-fm{animation:cb-bl .2s ease-in-out infinite}.cb-git1 .cb-ey{transform:translate(-1px,-1px)}
@keyframes cb-launch{0%,20%{transform:translateY(0);opacity:1}80%{transform:translateY(-16px);opacity:1}100%{transform:translateY(-16px);opacity:0}}
.cb-git2 .cb-stp{animation:cb-stamp 1.6s ease-in-out infinite}.cb-git2 .cb-mk{animation:cb-ink 1.6s linear infinite}
@keyframes cb-stamp{0%,30%,100%{transform:translateY(0)}45%,55%{transform:translateY(5px)}}@keyframes cb-ink{0%,44%{opacity:0}46%,100%{opacity:1}}
.cb-git3 .cb-k1{animation:cb-b1 3s linear infinite}.cb-git3 .cb-k2{animation:cb-b2 3s linear infinite}.cb-git3 .cb-k3{animation:cb-b3 3s linear infinite}
.cb-inst1 .cb-pa{animation:cb-drop 3s ease-out infinite}.cb-inst1 .cb-ey{transform:translate(-1px,-1px)}
@keyframes cb-drop{0%{transform:translateY(-6px);opacity:0}15%{opacity:1}70%,90%{transform:translateY(8px);opacity:1}100%{transform:translateY(8px);opacity:0}}
.cb-inst2 .cb-fl2{transform-origin:0 50%;animation:cb-fill 3s ease-in-out infinite}.cb-inst2 .cb-ar{animation:cb-arm 1s ease-in-out infinite}
@keyframes cb-fill{0%{transform:scaleX(0)}85%,100%{transform:scaleX(1)}}
.cb-inst3 .cb-lid{transform-origin:0 100%;animation:cb-lid 2s ease-in-out infinite}.cb-inst3 .cb-sp2{animation:cb-peek 2s linear infinite}
@keyframes cb-lid{0%,40%,100%{transform:translateY(0) rotate(0)}55%,75%{transform:translateY(-4px) rotate(-20deg)}}@keyframes cb-peek{0%,45%,90%,100%{opacity:0}55%,80%{opacity:1}}
.cb-ask1 .cb-qb{transform-origin:100% 100%;animation:cb-pulse 1.2s ease-in-out infinite}@keyframes cb-pulse{50%{transform:scale(1.1)}}
.cb-ask2 .cb-la{animation:cb-st .3s ease-in-out infinite}.cb-ask2 .cb-all{transform-origin:50% 100%;animation:cb-tilt 2s ease-in-out infinite}
.cb-ask2 .cb-e1{animation:cb-bl 1.2s ease-in-out infinite}.cb-ask2 .cb-e2{animation:cb-bl 1.2s ease-in-out infinite -.4s}.cb-ask2 .cb-e3{animation:cb-bl 1.2s ease-in-out infinite -.8s}
@keyframes cb-tilt{0%,100%{transform:rotate(0)}30%,70%{transform:rotate(-7deg)}}
.cb-ask3 .cb-sg{animation:cb-up .9s ease-in-out infinite}
.cb-long1 .cb-ar,.cb-long1 .cb-pr{animation:cb-sip 3s ease-in-out infinite}.cb-long1 .cb-stm{animation:cb-steam 1.8s ease-out infinite}
@keyframes cb-sip{0%,30%,80%,100%{transform:translate(0,0)}45%,65%{transform:translate(-5px,2px)}}@keyframes cb-steam{0%{transform:translateY(0);opacity:0}30%{opacity:.8}100%{transform:translateY(-4px);opacity:0}}
.cb-long2 .cb-ht{transform-origin:50% 100%;animation:cb-drain 4s linear infinite}.cb-long2 .cb-hb{transform-origin:50% 100%;animation:cb-coat 4s linear infinite}
.cb-long2 .cb-hs{animation:cb-bl .4s ease-in-out infinite}.cb-long2 .cb-la{animation:cb-st .5s ease-in-out infinite}@keyframes cb-drain{0%{transform:scaleY(1)}90%,100%{transform:scaleY(0)}}
.cb-long3 .cb-ar{animation:cb-wipe 2s ease-in-out infinite}.cb-long3 .cb-fly{animation:cb-fling 2s ease-out infinite}
@keyframes cb-wipe{0%,20%,80%,100%{transform:translate(0,0)}40%,60%{transform:translate(-4px,-6px)}}@keyframes cb-fling{0%,55%{transform:translate(0,0);opacity:0}60%{opacity:1}100%{transform:translate(6px,6px);opacity:0}}
.cb-comp1 .cb-sl{transform-origin:0 100%;animation:cb-close 2.4s ease-in-out infinite}.cb-comp1 .cb-ar{animation:cb-arm 2.4s ease-in-out infinite}
@keyframes cb-close{0%,10%{transform:rotate(-70deg)}50%,90%{transform:rotate(0)}100%{transform:rotate(-70deg)}}
.cb-comp2 .cb-stk{transform-origin:50% 100%;animation:cb-shrink 3s ease-in-out infinite}.cb-comp2 .cb-ey{transform:translateX(-1px)}
@keyframes cb-shrink{0%,10%{transform:scaleY(1)}70%,90%{transform:scaleY(.3)}100%{transform:scaleY(1)}}
.cb-comp3 .cb-pl{animation:cb-press 2s ease-in-out infinite}.cb-comp3 .cb-bx{transform-origin:50% 100%;animation:cb-squash 2s ease-in-out infinite}
@keyframes cb-press{50%{transform:translateY(12px)}}@keyframes cb-squash{50%{transform:scaleY(.6)}}
/* Five more takes for the looks a long task shows most, and a second take a build scene (Praj, 16 Oct). */
.cb-think4 .cb-ey{transform:translate(-1px,1px)}.cb-think4 .cb-pn{animation:cb-mv 3s ease-in-out infinite}.cb-think4 .cb-ar{animation:cb-tap 3s ease-in-out infinite}
@keyframes cb-mv{0%,40%{transform:translate(0,0)}55%{transform:translate(2px,-3px)}70%,100%{transform:translate(4px,0)}}
.cb-think5 .cb-pr{transform-origin:50% 50%;animation:cb-spin 3s linear infinite}.cb-think5 .cb-ey{animation:cb-look 3s ease-in-out infinite}
.cb-think6 .cb-c1{animation:cb-b1 4s linear infinite}.cb-think6 .cb-c2{animation:cb-b2 4s linear infinite}.cb-think6 .cb-c3{animation:cb-b3 4s linear infinite}
.cb-think6 .cb-ey{transform:translate(-1px,-1px)}.cb-think6 .cb-bd{animation:cb-bob 2s ease-in-out infinite}
.cb-think7 .cb-pz{animation:cb-fit 3s ease-in-out infinite}.cb-think7 .cb-ey{transform:translateX(-1px)}
@keyframes cb-fit{0%,15%,100%{transform:translate(-2px,-5px) rotate(20deg)}55%,85%{transform:translate(0,0) rotate(0)}}
.cb-think8 .cb-x1{animation:cb-alt 3s linear infinite}.cb-think8 .cb-x2{animation:cb-alt 3s linear infinite -1.5s}.cb-think8 .cb-ar{animation:cb-up 1.5s ease-in-out infinite}
.cb-read4 .cb-np{animation:cb-shake 2.4s ease-in-out infinite}.cb-read4 .cb-ey{animation:cb-scan 1.6s ease-in-out infinite}
@keyframes cb-shake{0%,70%,80%,100%{transform:translateY(0)}75%{transform:translateY(-1px)}}
.cb-read5 .cb-pr{transform-origin:0 100%;animation:cb-sweep 4s ease-in-out infinite}.cb-read5 .cb-ey{transform:translate(1px,-1px)}
@keyframes cb-sweep{0%,100%{transform:rotate(0)}50%{transform:rotate(-12deg)}}
.cb-read6 .cb-dr{animation:cb-open 3s ease-in-out infinite}.cb-read6 .cb-cd{animation:cb-peek 3s linear infinite}.cb-read6 .cb-ey{transform:translate(-1px,1px)}
@keyframes cb-open{0%,15%,100%{transform:translateX(0)}35%,80%{transform:translateX(-2px)}}
.cb-read7 .cb-bm{animation:cb-beam 1.6s ease-in-out infinite alternate}.cb-read7 .cb-ey{animation:cb-down 1.6s ease-in-out infinite alternate}
@keyframes cb-beam{to{transform:translateY(10px)}}
.cb-read8 .cb-pin{animation:cb-pin 2.4s ease-in infinite}.cb-read8 .cb-ey{transform:translate(-1px,1px)}
@keyframes cb-pin{0%{transform:translateY(-6px);opacity:0}30%{opacity:1}50%,90%{transform:translateY(0);opacity:1}100%{transform:translateY(0);opacity:0}}
.cb-test4 .cb-th{transform-origin:50% 100%;animation:cb-coat 3s ease-in-out infinite}.cb-test4 .cb-ey{transform:translateX(-1px)}
.cb-test5 .cb-bal{transform-origin:50% 0;animation:cb-sw 2s ease-in-out infinite}.cb-test5 .cb-ey{animation:cb-look 2s ease-in-out infinite}
.cb-test6 .cb-pk{animation:cb-poke 1.2s ease-in-out infinite}.cb-test6 .cb-jl{transform-origin:50% 100%;animation:cb-wob 1.2s ease-in-out infinite}
@keyframes cb-poke{0%,100%{transform:translateX(0)}40%{transform:translateX(-2px)}}
@keyframes cb-wob{0%,35%,100%{transform:scale(1,1)}45%{transform:scale(.88,1.1)}60%{transform:scale(1.08,.92)}75%{transform:scale(.97,1.03)}}
.cb-test7 .cb-lt{animation:cb-glow 1.4s ease-in-out infinite}.cb-test7 .cb-all{animation:cb-lean 3s ease-in-out infinite}.cb-test7 .cb-ey{transform:translate(-1px,-1px)}
@keyframes cb-lean{0%,100%{transform:translateX(0)}40%,70%{transform:translateX(-2px)}}
.cb-test8 .cb-pb{transform-origin:0 50%;animation:cb-fill 4s ease-in-out infinite}.cb-test8 .cb-ar{animation:cb-arm 1s ease-in-out infinite}.cb-test8 .cb-ey{transform:translate(-1px,1px)}
.cb-long4 .cb-pr{transform-origin:50% 100%;animation:cb-fan .4s ease-in-out infinite}.cb-long4 .cb-dp{animation:cb-drip 1.3s ease-in infinite}
@keyframes cb-fan{50%{transform:rotate(-25deg)}}
.cb-long5 .cb-sn{transform-origin:0 50%;animation:cb-bite 3s ease-in-out infinite}.cb-long5 .cb-cr{animation:cb-fall 1s ease-in infinite}.cb-long5 .cb-ey{transform:translateY(-1px)}
@keyframes cb-bite{0%{transform:scaleX(1)}90%{transform:scaleX(.35)}100%{transform:scaleX(1)}}
.cb-long6 .cb-mh{transform-origin:50% 100%;animation:cb-spin 1s linear infinite}.cb-long6 .cb-hh{transform-origin:0 50%;animation:cb-spin 6s linear infinite}.cb-long6 .cb-ey{transform:translate(-1px,-1px)}
.cb-long7 .cb-bt{transform-origin:50% 100%;animation:cb-drain 5s ease-in infinite}.cb-long7 .cb-bd{animation:cb-bob 2.5s ease-in-out infinite}.cb-long7 .cb-ey{transform:translateY(1px)}
.cb-long8 .cb-tm{animation:cb-belt .5s linear infinite}.cb-long8 .cb-bd{animation:cb-bob .5s ease-in-out infinite}.cb-long8 .cb-pr{animation:cb-drip 1s ease-in infinite}
.cb-long8 .cb-la{animation:cb-st .25s ease-in-out infinite}.cb-long8 .cb-lb{animation:cb-st .25s ease-in-out infinite -.12s}@keyframes cb-belt{to{transform:translateX(-8px)}}
.cb-build1 .cb-wg2{animation:cb-glow .4s ease-in-out infinite}.cb-build1 .cb-sk1{animation:cb-rise .6s ease-out infinite}
.cb-build1 .cb-sk2{animation:cb-rise .6s ease-out infinite -.2s}.cb-build1 .cb-sk3{animation:cb-rise .6s ease-out infinite -.4s}
.cb-saw1 .cb-dl{animation:cb-jit .15s ease-in-out infinite}.cb-saw1 .cb-ds{animation:cb-fall .8s ease-in infinite}.cb-saw1 .cb-ey{transform:translateX(-1px)}
.cb-type1 .cb-pc3{animation:cb-write 3s ease-in-out infinite}.cb-type1 .cb-ey{transform:translate(-1px,1px)}
.cb-type1 .cb-p1{animation:cb-b1 3s linear infinite}.cb-type1 .cb-p2{animation:cb-b2 3s linear infinite}.cb-type1 .cb-p3{animation:cb-b3 3s linear infinite}
@keyframes cb-write{0%,100%{transform:translate(0,0)}33%{transform:translate(-1px,3px)}66%{transform:translate(0,5px)}}
.cb-paint1 .cb-brm{transform-origin:50% 0;animation:cb-brush 1s ease-in-out infinite}.cb-paint1 .cb-pf1{animation:cb-puff 1s ease-out infinite}.cb-paint1 .cb-pf2{animation:cb-puff 1s ease-out infinite -.5s}
@keyframes cb-brush{50%{transform:rotate(14deg)}}@keyframes cb-puff{0%{transform:translate(0,0);opacity:.9}100%{transform:translate(-3px,-3px);opacity:0}}
.cb-gear1 .cb-cab{transform-origin:50% 0;animation:cb-cable 3s ease-in-out infinite}.cb-gear1 .cb-blk{animation:cb-hoist 3s ease-in-out infinite}
.cb-gear1 .cb-ey{transform:translate(-1px,-1px)}.cb-gear1 .cb-ar{animation:cb-arm 3s ease-in-out infinite}
@keyframes cb-cable{0%,100%{transform:scaleY(1)}50%{transform:scaleY(3)}}@keyframes cb-hoist{0%,100%{transform:translateY(0)}50%{transform:translateY(8px)}}
/* Result appears immediately; 5.72% of 14 s is a .8008 s reaction hold. */
.cb-testp .cb-ar{animation:cb-result-arm 14s ease-in-out infinite}.cb-testf .cb-ar{animation:cb-result-arm 14s ease-in-out infinite}
.cb-testp .cb-pr{animation:none}.cb-testf .cb-pr{animation:none}
@keyframes cb-result-arm{0%,5.72%{transform:none}7%{transform:translateY(1px)}8%,15%{transform:translateY(-3px)}17%,100%{transform:none}}
@media (prefers-reduced-motion:reduce){.cb *{animation:none!important}}
</style>`

const MINI_BODY = r(7, 10, 16, 12, O) + r(3, 14, 4, 4, O) + r(23, 14, 4, 4, O) + r(9, 12, 2, 2, I) + r(19, 12, 2, 2, I) + r(7, 22, 2, 4, O) + r(11, 22, 2, 4, O) + r(17, 22, 2, 4, O) + r(21, 22, 2, 4, O)
const MINI = g('cb-mini', `<g class="cb-vb" transform="translate(-7,17) scale(.4)">${MINI_BODY}</g>`)
const TICK = r(12, 3, 2, 2, '#1D9E75') + r(14, 5, 2, 2, '#1D9E75') + r(16, 3, 2, 2, '#1D9E75') + r(18, 1, 2, 2, '#1D9E75')

// Build: measure the wall with a ruler, then three hammer strikes, one new brick after each (Praj, 11 Oct).
// The wall stands left of the crab; the back claw holds the tools; the hammer pivots on its handle's foot.
const BR = '#B5532F', BR2 = '#93401F'
const BUILD = r(-5, 24, 4, 2, BR) + r(-1, 24, 4, 2, BR2)
  + g('cb-b1', r(-5, 22, 4, 2, BR2)) + g('cb-b2', r(-1, 22, 4, 2, BR)) + g('cb-b3', r(-3, 20, 4, 2, BR2))
  + g('cb-rl', g('', r(-5, 16, 9, 2, Y) + r(-4, 16, 1, 1, B) + r(-2, 16, 1, 1, B) + r(0, 16, 1, 1, B) + r(2, 16, 1, 1, B)))
  + g('cb-hm', g('', r(4, 9, 1, 7, B) + r(2, 7, 5, 2, G) + r(2, 7, 1, 2, '#5F636B')))
  + g('cb-du', r(-6, 18, 1, 1, '#E8DCC8') + r(0, 17, 1, 1, '#E8DCC8'))

// Four more build scenes, so a long build is not one hammer loop (Praj, 12 Oct). Each stands left of the
// crab, in the wall's spot, with the front claw on the tool.
const SAW = r(-6, 19, 9, 2, '#C8A165') + r(-5, 21, 1, 5, B) + r(1, 21, 1, 5, B) + r(-2, 19, 1, 1, B)
  + g('cb-sw', r(-4, 17, 7, 2, '#B4B2A9') + r(-4, 18, 7, 1, G) + r(3, 16, 2, 3, B))
  + g('cb-sd', r(-2, 21, 1, 1, '#E8DCC8')) + g('cb-sd2', r(-1, 21, 1, 1, '#E8DCC8'))
const LAPTOP = r(-6, 11, 8, 8, '#2C2C2A') + r(-6, 19, 10, 1, '#B4B2A9') + r(-6, 20, 10, 1, B) + r(-5, 21, 1, 5, B) + r(2, 21, 1, 5, B)
  + g('cb-l1', r(-5, 12, 5, 1, '#1D9E75')) + g('cb-l2', r(-4, 14, 5, 1, '#378ADD')) + g('cb-l3', r(-4, 16, 3, 1, '#EF9F27'))
  + g('cb-cu', r(0, 16, 1, 1, '#F4F3EE'))
const PAINT = r(-6, 6, 6, 20, '#4A4A48') + g('cb-pf', r(-6, 6, 6, 20, '#378ADD'))
  + g('cb-ro', r(-1, 12, 2, 5, '#F4F3EE') + r(1, 14, 2, 1, G) + r(2, 14, 1, 5, B))
const GEAR = g('cb-g1', r(-4, 15, 5, 5, G) + r(-3, 13, 3, 2, '#B4B2A9') + r(-3, 20, 3, 2, G) + r(-6, 16, 2, 3, G) + r(1, 16, 2, 3, G) + r(-2, 17, 1, 1, I))
  + g('cb-g2', r(-4, 8, 3, 3, Y) + r(-3, 6, 1, 2, B) + r(-3, 11, 1, 2, Y) + r(-6, 9, 2, 1, Y) + r(-1, 9, 2, 1, Y))

// [prop drawn on the body, extra drawn beside the crab, claw height (14 = resting)]
const LOOK = {
  browse: ['', r(-6, 10, 9, 8, I) + r(-5, 11, 7, 6, G) + g('cb-motion', r(-4, 12, 1, 4, CREAM) + r(-3, 13, 2, 1, CREAM) + r(-2, 14, 1, 2, CREAM)) + r(-3, 18, 2, 2, B)],
  mcp: ['', r(-6, 12, 4, 7, G) + r(-5, 14, 2, 3, I) + g('cb-motion', r(-2, 15, 4, 1, B) + r(1, 14, 2, 3, G) + r(2, 15, 2, 1, I))],
  plan: ['', r(-6, 9, 8, 13, B) + r(-5, 10, 6, 11, CREAM) + r(-3, 8, 2, 2, G) + r(-4, 12, 1, 1, G) + r(-2, 12, 2, 1, G) + r(-4, 16, 1, 1, G) + g('cb-motion', r(-4, 16, 1, 2, Y) + r(-3, 15, 1, 2, Y))],
  skill: ['', g('cb-motion', r(-4, 8, 1, 2, Y) + r(-6, 10, 2, 1, Y) + r(1, 9, 2, 1, Y)) + r(-6, 15, 4, 6, B) + r(-2, 14, 4, 7, B) + r(-5, 15, 3, 5, CREAM) + r(-2, 15, 3, 5, CREAM) + r(-2, 15, 1, 6, G)],
  sync: ['', r(-5, 9, 1, 12, G) + r(1, 9, 1, 5, G) + r(0, 14, 1, 2, G) + r(-1, 16, 1, 2, G) + r(-2, 18, 1, 1, G) + r(-4, 18, 2, 1, G) + g('cb-motion', r(-6, 10, 3, 2, Y) + r(0, 10, 3, 2, Y))],
  ship: ['', r(-6, 24, 2, 2, G) + r(-4, 22, 2, 2, G) + r(-2, 20, 2, 2, G) + r(0, 18, 2, 2, G) + g('cb-motion', r(-5, 15, 6, 6, B) + r(-4, 16, 4, 4, CREAM) + r(-3, 16, 1, 4, B))],
  read: [r(25, 6, 4, 1, G) + r(24, 7, 1, 3, G) + r(29, 7, 1, 3, G) + r(25, 10, 4, 1, G) + r(25, 7, 4, 3, 'rgba(169,214,245,.6)') + r(24, 11, 2, 3, B), '', 10],
  build: ['', BUILD],
  saw: ['', SAW],
  type: ['', LAPTOP],
  paint: ['', PAINT],
  gear: ['', GEAR],
  testp: [TICK],
  fixed: [r(6, 2, 2, 2, '#1D9E75') + r(12, 0, 2, 2, Y) + r(19, 2, 2, 2, '#378ADD') + r(24, 1, 2, 2, '#D4537E')],
  testf: [r(12, 2, 2, 2, '#E24B4A') + r(14, 4, 2, 2, '#E24B4A') + r(16, 2, 2, 2, '#E24B4A') + r(12, 6, 2, 2, '#E24B4A') + r(16, 6, 2, 2, '#E24B4A')],
  debug: [r(14, 1, 2, 5, '#EF9F27') + r(14, 7, 2, 2, '#EF9F27')],
  web: [r(14, 4, 1, 6, G) + g('cb-dot', r(13, 2, 3, 2, '#E24B4A')) + g('cb-wv', r(10, 1, 1, 2, G) + r(18, 1, 1, 2, G))],
  sub: ['', MINI],
  codex: [r(24, 7, 5, 4, B) + r(26, 7, 1, 4, Y), '', 10],
  git: [r(26, 2, 1, 12, G) + g('cb-fl', r(27, 2, 4, 3, '#1D9E75'))],
  inst: [r(9, 4, 12, 6, B) + r(14, 4, 2, 6, Y)],
  ask: [r(13, 1, 4, 1, '#378ADD') + r(17, 2, 1, 2, '#378ADD') + r(15, 4, 2, 1, '#378ADD') + r(15, 5, 1, 2, '#378ADD') + r(15, 8, 1, 1, '#378ADD'), '', 10],
  long: [r(5, 8, 1, 1, '#85B7EB') + r(4, 9, 3, 2, '#85B7EB')],
  dizzy: [r(9, 4, 2, 2, Y) + r(19, 4, 2, 2, Y) + r(14, 1, 2, 2, Y) + r(14, 7, 2, 2, Y)],
  night: [r(6, 6, 18, 3, '#3C3489') + r(9, 4, 12, 2, '#3C3489') + r(13, 2, 6, 2, '#3C3489') + r(19, 1, 3, 3, '#F4F3EE'), g('cb-moon', r(-3, 2, 3, 3, '#FAC775') + r(-4, 3, 1, 2, '#FAC775'))],
}
// The three extra takes of each mood (Praj, 12 Oct): a prop on the body, a set beside it, a claw height.
const FUR = '#C3CBD6'  // costume white: near-white vanishes on the light theme (seen in Chromium, 17 Nov)
const GRN = '#1D9E75', RED = '#E24B4A', BLU = '#378ADD', WH = '#F4F3EE', LG = '#B4B2A9', DK = '#2C2C2A', ORG = '#EF9F27'
const PINK = '#D4537E', SKY = '#85B7EB', WOOD = '#C8A165', GLASS = 'rgba(200,220,235,.35)'
const mini = (cls, x, y, s) => g(cls, `<g class="cb-vb" transform="translate(${x},${y}) scale(${s})">${r(7, 10, 16, 12, O) + r(3, 14, 4, 4, O) + r(23, 14, 4, 4, O) + r(9, 12, 2, 2, I) + r(19, 12, 2, 2, I) + r(7, 22, 2, 4, O) + r(11, 22, 2, 4, O) + r(17, 22, 2, 4, O) + r(21, 22, 2, 4, O)}</g>`)
const note = (x, y) => r(x + 1, y, 1, 3, WH) + r(x, y + 3, 2, 2, WH) + r(x + 2, y, 1, 1, WH)
const LIGHT = (lit, c, cls) => r(-5, 6, 6, 16, DK) + r(-3, 22, 2, 4, G)
  + [0, 1, 2].map(k => k === lit ? g(cls, r(-4, 7 + 5 * k, 4, 4, c)) : r(-4, 7 + 5 * k, 4, 4, '#3a3a38')).join('')
const BUG = r(-4, 23, 3, 2, '#639922') + r(-5, 22, 1, 1, LG) + r(-1, 22, 1, 1, LG) + r(-5, 25, 1, 1, LG) + r(-1, 25, 1, 1, LG)
const ROBOT = r(-6, 10, 7, 6, G) + g('cb-re', r(-5, 12, 2, 2, SKY) + r(-2, 12, 2, 2, SKY)) + r(-3, 8, 1, 2, G) + r(-5, 16, 5, 6, LG) + r(-5, 22, 1, 4, G) + r(-2, 22, 1, 4, G)
// The web takes' globe and water beside the crab; on the stage they give way to the stage's own (stageArt).
const WEB_GLOBE = r(-4, 10, 6, 8, BLU) + r(-5, 11, 8, 6, BLU) + g('cb-p1', r(-4, 11, 3, 2, GRN)) + g('cb-p2', r(-1, 13, 3, 3, GRN)) + g('cb-p3', r(-4, 15, 2, 2, GRN)) + r(-2, 18, 2, 2, G) + r(-4, 20, 6, 1, G)
const WEB_WAVE = r(-6, 27, 38, 1, BLU) + g('cb-wa', r(-6, 22, 6, 5, BLU) + r(-5, 20, 3, 2, BLU) + r(-4, 19, 2, 1, WH))
const bird = (cls) => g(cls, r(14, 3, 1, 1, WH) + r(15, 4, 1, 1, WH) + r(16, 3, 1, 1, WH))

// Authored calendar props use y >= 8: (8 + 2) * 41/30 = 13.67 stage pixels.
const SHADES = g('cb-shades', r(8, 12, 5, 3, I) + r(13, 12, 5, 1, I) + r(18, 12, 5, 3, I))
const DRINK = g('cb-sip-mouth', r(17, 16, 2, 1, I)) + g('cb-sip', r(24, 17, 4, 6, SKY) + r(24, 22, 4, 1, FUR)
  + g('cb-straw', r(25, 17, 1, 4, B) + r(21, 17, 5, 1, B)))
const CLOCK = g('cb-clock', r(-6, 8, 9, 9, B) + r(-5, 9, 7, 7, FUR)
  + r(-2, 9, 1, 1, I) + r(1, 12, 1, 1, I)
  + r(-1, 13, 1, 1, I) + r(0, 14, 1, 1, I)
  + g('cb-clock-hand', r(-2, 9, 1, 4, I)))
const BEACH = g('cb-chair', r(5, 18, 1, 8, B) + r(6, 21, 19, 2, FUR) + r(23, 23, 1, 3, B))
  + g('cb-cooler', r(-5, 20, 7, 6, SKY) + r(-5, 19, 7, 1, FUR) + r(-3, 21, 3, 1, I))
// MON in the same letters as SUN (17 Nov, in Chromium: a pixel M with a tiny ON beside it stuck out past the SUN page).
const CALENDAR = g('cb-calendar', r(-6, 12, 9, 10, B) + r(-5, 13, 8, 9, FUR)
  + g('cb-mon-page', `<text x="-4.7" y="19" font-family="sans-serif" font-size="3.3" fill="${I}">MON</text>`)
  + g('cb-sun-page', r(-5, 13, 8, 9, FUR) + `<text x="-4.5" y="19" font-family="sans-serif" font-size="3.3" fill="${I}">SUN</text>`))
const ALARM = g('cb-alarm', r(23, 22, 7, 4, BLU) + r(23, 20, 2, 2, B) + r(28, 20, 2, 2, B)
  + r(24, 22, 5, 3, FUR) + g('cb-alarm-hand', r(26, 22, 1, 3, I)))
const FIREWORK = g('cb-rocket', r(-2, 23, 1, 3, Y)) + g('cb-firework',
  r(-2, 11, 1, 3, Y) + r(-2, 17, 1, 3, Y) + r(-6, 15, 3, 1, ORG) + r(0, 15, 3, 1, ORG)
  + r(-5, 12, 1, 1, PINK) + r(1, 12, 1, 1, PINK) + r(-5, 18, 1, 1, BLU) + r(1, 18, 1, 1, BLU))

const TAKE = {
  idle_friday: [SHADES + DRINK, CLOCK],
  done_friday: [SHADES + DRINK + g('cb-briefcase', r(25, 18, 5, 4, B) + r(26, 17, 3, 1, G)), CLOCK],
  idle_weekend: [SHADES + DRINK, BEACH],
  doze_weekend: [SHADES + DRINK, BEACH],
  done_weekend: [SHADES + DRINK, BEACH],
  idle_sundayNight: [g('cb-sigh', r(23, 17, 3, 1, FUR)), CALENDAR + ALARM],
  done_sundayNight: [g('cb-sigh', r(23, 17, 3, 1, FUR)), CALENDAR + ALARM],
  browse1: ['', g('cb-long-page', r(-6, 8, 9, 17, FUR) + r(-5, 9, 6, 14, CREAM)
    + g('cb-page-lines', [10, 13, 16, 19, 22].map(y => r(-4, y, 4, 1, G)).join(''))
    + r(1, 9, 1, 14, G) + g('cb-scrollbar', r(1, 9, 1, 4, BLU)))],
  mcp1: ['', g('cb-sockets', r(-6, 14, 10, 7, G) + [0, 1, 2].map(i =>
    r(-5 + i * 3, 15, 2, 4, I) + g(`cb-socket${i + 1}`, r(-5 + i * 3, 15, 2, 2, GRN))).join(''))],
  plan1: ['', g('cb-pinboard', r(-6, 8, 10, 16, B) + r(-5, 9, 8, 14, WOOD)
    + g('cb-note1', r(-5, 10, 4, 5, Y) + r(-4, 10, 1, 1, RED))
    + g('cb-note2', r(-1, 17, 4, 5, SKY) + r(0, 17, 1, 1, RED)))],
  skill1: ['', r(-6, 8, 9, 2, B) + g('cb-scroll', r(-5, 10, 7, 13, CREAM)
    + r(-4, 12, 5, 1, B) + r(-4, 15, 4, 1, B) + r(-4, 18, 5, 1, B) + r(-6, 23, 9, 2, B))
    + g('cb-scroll-spark', r(-2, 12, 1, 5, Y) + r(-4, 14, 5, 1, Y))],
  sync1: ['', g('cb-arrows', r(-5, 11, 7, 2, BLU) + r(0, 9, 2, 2, BLU) + r(0, 13, 2, 2, BLU)
    + r(-5, 19, 7, 2, GRN) + r(-5, 17, 2, 2, GRN) + r(-5, 21, 2, 2, GRN))],
  ship1: ['', g('cb-delivery', g('cb-parachute', r(-6, 8, 9, 2, SKY) + r(-5, 10, 1, 5, G) + r(1, 10, 1, 5, G))
    + g('cb-crate', r(-5, 15, 7, 7, B) + r(-4, 16, 5, 5, WOOD) + r(-2, 15, 1, 7, Y)))],
  idle1: [r(14, 17, 2, 2, I) + g('cb-n1', note(24, 5)) + g('cb-n2', note(27, 3))],
  idle2: [''],
  idle3: ['', g('cb-bf', g('cb-wg', r(-5, 6, 2, 2, Y) + r(-2, 6, 2, 2, Y)) + r(-3, 6, 1, 3, B))],
  think1: [r(13, 1, 4, 4, Y) + r(14, 5, 2, 2, G)],
  think2: [g('cb-d1', r(10, 5, 2, 2, DIM)) + g('cb-d2', r(14, 4, 2, 2, DIM)) + g('cb-d3', r(18, 3, 2, 2, DIM))],
  think3: [''],
  read1: ['', r(-5, 14, 4, 6, WH) + r(-1, 14, 4, 6, CREAM) + r(-4, 16, 2, 1, G) + r(-4, 18, 2, 1, G) + r(0, 16, 2, 1, G) + g('cb-pg', r(-1, 14, 4, 6, WH))],
  read2: ['', r(-5, 8, 8, 2, B) + g('cb-sc', r(-4, 10, 6, 12, CREAM) + r(-3, 12, 4, 1, G) + r(-3, 15, 3, 1, G) + r(-3, 18, 4, 1, G))],
  read3: [r(8, 11, 4, 1, G) + r(18, 11, 4, 1, G) + r(12, 11, 6, 1, G) + r(8, 12, 4, 3, 'rgba(169,214,245,.35)') + r(18, 12, 4, 3, 'rgba(169,214,245,.35)'),
    r(-5, 12, 7, 9, WH) + r(-4, 14, 5, 1, G) + r(-4, 16, 4, 1, G) + r(-4, 18, 5, 1, G) + g('cb-hl', r(-4, 14, 5, 1, 'rgba(245,197,66,.6)'))],
  test1: ['', r(-3, 10, 3, 4, GLASS) + r(-5, 14, 7, 8, GLASS) + r(-5, 17, 7, 5, GRN) + g('cb-bu1', r(-3, 17, 1, 1, WH)) + g('cb-bu2', r(-1, 18, 1, 1, WH))],
  test2: ['', r(-5, 9, 8, 13, B) + r(-4, 11, 6, 10, WH) + r(-2, 8, 2, 2, G) + r(-1, 12, 3, 1, G) + r(-1, 15, 3, 1, G) + r(-1, 18, 3, 1, G)
    + g('cb-k1', r(-3, 12, 1, 1, GRN)) + g('cb-k2', r(-3, 15, 1, 1, GRN)) + g('cb-k3', r(-3, 18, 1, 1, GRN))],
  test3: ['', r(-4, 11, 3, 2, G) + r(-5, 13, 7, 7, WH) + g('cb-hd', r(-2, 14, 1, 3, I)) + r(-2, 16, 1, 1, RED)],
  testp1: ['', g('cb-tk', r(-6, 15, 2, 2, GRN) + r(-4, 17, 2, 2, GRN) + r(-2, 15, 2, 2, GRN) + r(0, 13, 2, 2, GRN) + r(2, 11, 2, 2, GRN))],
  testp2: ['', LIGHT(2, GRN, 'cb-gl')],
  testp3: [r(14, 0, 2, 2, Y) + r(12, 2, 6, 2, Y) + r(13, 4, 4, 2, Y) + r(12, 6, 2, 1, Y) + r(16, 6, 2, 1, Y), '', 10],
  testf1: ['', LIGHT(0, RED, 'cb-rd')],
  testf2: [r(9, 1, 12, 3, G) + r(11, 0, 8, 1, G) + g('cb-r1', r(11, 5, 1, 2, BLU)) + g('cb-r2', r(15, 5, 1, 2, BLU)) + g('cb-r3', r(19, 5, 1, 2, BLU))],
  testf3: ['', g('cb-x', r(-5, 12, 2, 2, RED) + r(-1, 12, 2, 2, RED) + r(-3, 14, 2, 2, RED) + r(-5, 16, 2, 2, RED) + r(-1, 16, 2, 2, RED))],
  debug1: ['', g('cb-bug', BUG)],
  debug2: [r(26, 6, 2, 6, G) + r(25, 4, 4, 2, G) + r(25, 3, 1, 1, G) + r(28, 3, 1, 1, G), '', 12],
  debug3: ['', BUG + g('cb-mg', r(-5, 15, 5, 1, G) + r(-6, 16, 1, 4, G) + r(0, 16, 1, 4, G) + r(-5, 20, 5, 1, G) + r(-5, 16, 5, 4, 'rgba(169,214,245,.45)') + r(1, 20, 1, 1, B) + r(2, 21, 1, 1, B))],
  dizzy1: [''],
  dizzy2: [bird('cb-bi1') + bird('cb-bi2')],
  dizzy3: [r(12, 3, 6, 1, LG) + r(17, 4, 1, 2, LG) + r(13, 6, 5, 1, LG) + r(13, 5, 1, 1, LG)],
  fixed1: ['', r(-4, 21, 3, 3, Y) + r(-5, 24, 2, 2, Y) + g('cb-s1', r(-3, 12, 1, 4, PINK)) + g('cb-s2', r(-1, 11, 1, 4, BLU)) + g('cb-s3', r(1, 13, 1, 3, GRN))],
  fixed2: ['', g('cb-fw', r(-2, 6, 2, 2, Y) + r(-2, 2, 2, 2, ORG) + r(-2, 10, 2, 2, ORG) + r(-6, 6, 2, 2, ORG) + r(2, 6, 2, 2, ORG) + r(-5, 3, 1, 1, PINK) + r(1, 3, 1, 1, PINK) + r(-5, 10, 1, 1, PINK) + r(1, 10, 1, 1, PINK))
    + g('cb-fw2', r(27, 2, 2, 2, Y) + r(27, -1, 2, 2, BLU) + r(27, 5, 2, 2, BLU) + r(24, 2, 2, 2, BLU) + r(30, 2, 2, 2, BLU))],
  fixed3: [r(23, 3, 6, 4, Y) + r(24, 7, 4, 1, Y) + r(25, 8, 2, 2, Y) + r(24, 10, 4, 1, Y) + r(22, 4, 1, 2, Y) + r(29, 4, 1, 2, Y) + g('cb-sp', r(21, 1, 1, 1, WH) + r(30, 1, 1, 1, WH)), '', 10],
  done1: ['', r(-3, 8, 1, 18, G) + g('cb-fg', r(-2, 8, 2, 2, WH) + r(0, 8, 2, 2, G) + r(2, 8, 2, 2, WH) + r(-2, 10, 2, 2, G) + r(0, 10, 2, 2, WH) + r(2, 10, 2, 2, G)), 10],
  done2: ['', '', 10],
  done3: [r(4, 6, 1, 1, Y) + r(26, 4, 1, 1, Y) + r(15, 2, 1, 1, Y)],
  doze1: [r(9, 6, 12, 4, BLU) + r(18, 4, 4, 2, BLU) + r(22, 5, 2, 2, WH) + g('cb-bb', r(14, 16, 3, 3, 'rgba(169,214,245,.6)'))],
  doze2: [r(5, 16, 20, 6, '#534AB7') + r(5, 16, 20, 1, '#AFA9EC')],
  doze3: ['', r(-6, 20, 8, 1, WOOD) + r(-6, 23, 8, 1, WOOD) + r(-5, 19, 1, 7, WOOD) + r(0, 19, 1, 7, WOOD)
    + g('cb-sh', r(-6, 12, 4, 3, WH) + r(-3, 12, 2, 2, G) + r(-5, 15, 1, 1, G) + r(-3, 15, 1, 1, G))],
  night1: ['', r(-3, 6, 1, 2, G) + r(-5, 8, 5, 1, G) + g('cb-ln', r(-6, 7, 7, 9, 'rgba(250,199,117,.15)') + r(-4, 9, 3, 5, '#FAC775')) + r(-5, 14, 5, 1, G)],
  night2: ['', r(1, 13, 2, 2, G) + r(-1, 11, 3, 2, G) + r(-3, 9, 3, 2, LG) + r(-5, 7, 3, 2, LG) + r(-1, 15, 1, 11, B) + r(-3, 22, 1, 4, B) + r(1, 22, 1, 4, B)
    + g('cb-t1', r(-4, 1, 1, 1, WH)) + g('cb-t2', r(1, -1, 1, 1, WH)) + g('cb-t3', r(4, 3, 1, 1, WH))],
  night3: ['', r(4, 2, 1, 1, G) + r(-4, 6, 1, 1, G) + g('cb-ss', r(24, 0, 2, 2, '#FAC775') + r(26, 0, 3, 1, 'rgba(250,199,117,.5)'))],
  web1: ['', WEB_GLOBE],
  web2: [r(4, 26, 22, 1, WOOD), WEB_WAVE],
  web3: [r(14, 5, 2, 5, G) + r(14, 4, 2, 1, RED) + g('cb-a1', r(11, 3, 1, 1, SKY) + r(12, 2, 6, 1, SKY) + r(18, 3, 1, 1, SKY)) + g('cb-a2', r(9, 1, 1, 1, SKY) + r(10, 0, 10, 1, SKY) + r(20, 1, 1, 1, SKY))],
  sub1: ['', g('cb-mini', mini('', -7, 17, .4) + r(-5, 18, 5, 3, B) + r(-3, 18, 1, 3, Y))],
  sub2: [r(24, 6, 3, 4, G) + r(25, 4, 1, 2, G), mini('cb-mini', -7, 17, .4) + g('cb-s1', r(1, 19, 1, 2, SKY)) + g('cb-s2', r(2, 18, 1, 4, SKY)), 10],
  sub3: ['', mini('cb-m1', -7, 19, .28) + mini('cb-m2', -2, 19, .28)],
  codex1: [r(24, 4, 3, 7, DK) + r(25, 5, 1, 1, SKY) + g('cb-tk', r(14, 17, 3, 2, I)) + g('cb-w1', r(28, 4, 1, 3, SKY)) + g('cb-w2', r(30, 3, 1, 5, SKY)), '', 10],
  codex2: ['', ROBOT + g('cb-pc', r(1, 17, 3, 3, B) + r(2, 17, 1, 3, Y))],
  codex3: [g('cb-q2', r(18, 1, 8, 4, WH) + r(19, 5, 1, 1, WH) + r(20, 3, 1, 1, G) + r(22, 3, 1, 1, G) + r(24, 3, 1, 1, G)),
    ROBOT + g('cb-q1', r(-6, 2, 7, 4, WH) + r(-3, 6, 1, 1, WH) + r(-5, 4, 1, 1, G) + r(-3, 4, 1, 1, G) + r(-1, 4, 1, 1, G))],
  git1: ['', r(-5, 24, 7, 2, G) + g('cb-rk', r(-3, 14, 3, 6, WH) + r(-2, 12, 1, 2, RED) + r(-2, 15, 1, 1, BLU) + r(-4, 18, 1, 2, RED) + r(0, 18, 1, 2, RED) + g('cb-fm', r(-3, 20, 3, 2, ORG) + r(-2, 22, 1, 1, Y)))],
  git2: ['', r(-6, 24, 9, 2, WH) + g('cb-mk', r(-4, 24, 4, 1, GRN)) + g('cb-stp', r(-3, 13, 2, 4, B) + r(-4, 12, 4, 1, B) + r(-5, 17, 6, 2, RED))],
  git3: ['', r(-4, 7, 1, 17, G) + r(-5, 21, 3, 3, GRN) + g('cb-k1', r(-5, 16, 3, 3, GRN)) + g('cb-k2', r(-5, 11, 3, 3, GRN)) + g('cb-k3', r(-5, 6, 3, 3, Y))],
  inst1: ['', g('cb-pa', r(-5, 4, 8, 2, PINK) + r(-6, 6, 10, 1, PINK) + r(-6, 7, 1, 4, LG) + r(3, 7, 1, 4, LG) + r(-4, 11, 5, 4, B) + r(-2, 11, 1, 4, Y))],
  inst2: ['', r(-6, 6, 10, 4, G) + r(-5, 7, 8, 2, DK) + g('cb-fl2', r(-5, 7, 8, 2, GRN))],
  inst3: ['', r(-5, 18, 8, 6, B) + r(-2, 18, 2, 6, Y) + g('cb-lid', r(-6, 16, 9, 2, '#8A5A30')) + g('cb-sp2', r(-3, 12, 1, 1, Y) + r(1, 11, 1, 1, Y) + r(-5, 13, 1, 1, Y))],
  ask1: ['', g('cb-qb', r(-6, 6, 8, 8, WH) + r(1, 13, 2, 1, WH) + r(2, 14, 1, 1, WH) + r(-4, 8, 3, 1, BLU) + r(-2, 9, 1, 1, BLU) + r(-3, 10, 1, 1, BLU) + r(-3, 12, 1, 1, BLU))],
  ask2: [r(9, 2, 12, 5, WH) + r(12, 7, 2, 1, WH) + g('cb-e1', r(11, 4, 2, 1, G)) + g('cb-e2', r(14, 4, 2, 1, G)) + g('cb-e3', r(17, 4, 2, 1, G))],
  ask3: ['', g('cb-sg', r(-2, 12, 1, 14, B) + r(-6, 3, 10, 9, WH) + r(-3, 4, 4, 1, BLU) + r(1, 5, 1, 2, BLU) + r(-1, 7, 2, 1, BLU) + r(-1, 8, 1, 1, BLU) + r(-1, 10, 1, 1, BLU))],
  long1: [r(25, 8, 4, 5, WH) + r(29, 9, 1, 3, WH) + r(25, 8, 4, 1, B) + g('cb-stm', r(26, 5, 1, 2, LG) + r(28, 3, 1, 2, LG)), '', 12],
  long2: ['', r(-6, 8, 8, 1, B) + r(-6, 21, 8, 1, B) + r(-5, 9, 6, 5, GLASS) + r(-3, 14, 2, 2, GLASS) + r(-5, 16, 6, 5, GLASS)
    + g('cb-ht', r(-5, 10, 6, 4, Y)) + g('cb-hs', r(-3, 14, 1, 3, Y)) + g('cb-hb', r(-5, 17, 6, 4, Y))],
  long3: [g('cb-fly', r(24, 6, 1, 1, SKY) + r(23, 7, 3, 2, SKY))],
  comp1: ['', r(-6, 16, 9, 8, B) + r(-6, 19, 9, 1, '#5A3418') + r(-4, 14, 3, 2, PINK) + g('cb-sl', r(-6, 13, 9, 3, '#8A5A30') + r(-3, 11, 2, 2, G))],
  comp2: ['', g('cb-stk', r(-5, 6, 8, 18, WH) + r(-5, 9, 8, 1, LG) + r(-5, 13, 8, 1, LG) + r(-5, 17, 8, 1, LG) + r(-5, 21, 8, 1, LG))],
  comp3: ['', r(-6, 4, 1, 22, G) + r(2, 4, 1, 22, G) + r(-6, 3, 9, 2, G) + g('cb-bx', r(-5, 16, 7, 10, B)) + g('cb-pl', r(-5, 6, 7, 2, LG) + r(-2, 5, 1, 1, G))],
  think4: ['', r(-6, 24, 2, 2, WH) + r(-4, 24, 2, 2, DK) + r(-2, 24, 2, 2, WH) + r(0, 24, 2, 2, DK)
    + g('cb-pn', r(-5, 17, 2, 2, LG) + r(-5, 19, 2, 3, LG) + r(-6, 22, 4, 2, LG))],
  think5: [r(13, 2, 4, 4, G) + r(14, 0, 2, 2, G) + r(14, 6, 2, 2, G) + r(11, 3, 2, 2, G) + r(17, 3, 2, 2, G) + r(14, 3, 2, 2, I)],
  think6: ['', r(-6, 5, 10, 10, '#3B4A3F') + r(-6, 15, 10, 1, WOOD) + r(-5, 16, 1, 10, WOOD) + r(2, 16, 1, 10, WOOD)
    + g('cb-c1', r(-5, 7, 4, 1, WH)) + g('cb-c2', r(-4, 10, 6, 1, WH)) + g('cb-c3', r(-5, 12, 3, 1, Y))],
  think7: ['', r(-6, 14, 4, 6, BLU) + r(-2, 16, 1, 2, BLU) + g('cb-pz', r(-1, 14, 4, 2, Y) + r(0, 16, 3, 2, Y) + r(-1, 18, 4, 2, Y))],
  think8: [g('cb-x1', r(13, 1, 4, 1, DIM) + r(17, 2, 1, 2, DIM) + r(15, 4, 2, 1, DIM) + r(15, 5, 1, 2, DIM) + r(15, 8, 1, 1, DIM))
    + g('cb-x2', r(14, 0, 2, 6, Y) + r(14, 7, 2, 2, Y))],
  read4: ['', g('cb-np', r(-6, 9, 10, 11, CREAM) + r(-5, 10, 8, 2, G) + r(-5, 13, 3, 3, LG) + r(-1, 13, 3, 1, G) + r(-1, 15, 3, 1, G) + r(-5, 17, 8, 1, G))],
  read5: [r(25, 7, 3, 3, G) + r(27, 5, 3, 3, LG) + r(29, 3, 3, 2, G), '', 10],
  read6: ['', g('cb-cd', r(-5, 7, 5, 3, WH)) + r(-6, 10, 8, 16, B) + r(-6, 17, 8, 1, '#5A3418') + g('cb-dr', r(-6, 11, 8, 5, '#8A5A30') + r(-3, 13, 2, 1, Y))],
  read7: ['', r(-5, 9, 7, 11, WH) + r(-4, 11, 5, 1, G) + r(-4, 13, 4, 1, G) + r(-4, 15, 5, 1, G) + r(-4, 17, 3, 1, G)
    + g('cb-bm', r(-6, 9, 9, 1, 'rgba(29,158,117,.8)'))],
  read8: ['', r(-6, 14, 10, 9, CREAM) + r(-5, 16, 2, 1, BLU) + r(-3, 17, 3, 1, BLU) + r(0, 18, 3, 1, BLU) + r(-6, 21, 10, 2, '#9CC08A')
    + g('cb-pin', r(-2, 8, 3, 3, RED) + r(-1, 11, 1, 3, G))],
  test4: ['', r(-3, 6, 3, 15, GLASS) + r(-4, 20, 5, 5, RED) + g('cb-th', r(-2, 8, 1, 13, RED)) + r(1, 9, 1, 1, G) + r(1, 12, 1, 1, G) + r(1, 15, 1, 1, G)],
  test5: ['', r(-2, 10, 1, 14, G) + r(-5, 24, 7, 2, G)
    + g('cb-bal', r(-6, 9, 9, 1, G) + r(-5, 10, 1, 3, LG) + r(1, 10, 1, 3, LG) + r(-6, 13, 3, 1, LG) + r(0, 13, 3, 1, LG) + r(-6, 12, 2, 1, Y) + r(1, 12, 1, 1, GRN))],
  test6: ['', g('cb-jl', r(-6, 17, 7, 9, '#7FC8A9') + r(-5, 18, 2, 2, 'rgba(255,255,255,.5)')) + g('cb-pk', r(1, 20, 4, 1, B))],
  test7: ['', r(-6, 24, 8, 2, G) + r(0, 12, 2, 12, G) + r(-5, 19, 6, 1, DK) + r(-4, 18, 4, 1, SKY) + r(-4, 9, 3, 7, LG) + r(-4, 7, 3, 2, G)
    + r(-3, 16, 1, 2, G) + g('cb-lt', r(-3, 22, 2, 1, Y))],
  test8: ['', r(-6, 20, 10, 4, G) + r(-5, 21, 8, 2, DK) + g('cb-pb', r(-5, 21, 8, 2, GRN))],
  long4: [r(26, 9, 1, 5, B) + r(24, 4, 5, 5, PINK) + r(25, 5, 3, 3, '#E88AAB'), g('cb-dp', r(5, 8, 1, 1, SKY) + r(4, 9, 3, 2, SKY)), 10],
  long5: [g('cb-sn', r(12, 16, 6, 1, '#E8B04A') + r(12, 17, 6, 1, '#7BA05B') + r(12, 18, 6, 1, RED) + r(12, 19, 6, 1, '#E8B04A'))
    + g('cb-cr', r(14, 21, 1, 1, '#E8B04A') + r(16, 22, 1, 1, '#E8B04A'))],
  long6: ['', r(-5, 4, 8, 8, WH) + r(-6, 5, 1, 6, G) + r(3, 5, 1, 6, G) + r(-5, 3, 8, 1, G) + r(-5, 12, 8, 1, G)
    + g('cb-mh', r(-2, 5, 1, 3, I)) + g('cb-hh', r(-2, 8, 3, 1, I))],
  long7: ['', r(-5, 9, 7, 15, G) + r(-4, 10, 5, 13, DK) + r(-3, 8, 3, 1, G) + g('cb-bt', r(-4, 10, 5, 13, GRN))],
  long8: [r(5, 8, 1, 1, SKY) + r(4, 9, 3, 2, SKY), r(-5, 13, 1, 13, G) + r(-5, 13, 6, 1, G) + r(-6, 26, 38, 1, G)
    + g('cb-tm', r(-6, 26, 2, 1, LG) + r(2, 26, 2, 1, LG) + r(10, 26, 2, 1, LG) + r(18, 26, 2, 1, LG) + r(26, 26, 2, 1, LG) + r(34, 26, 2, 1, LG))],
  build1: [r(8, 11, 14, 3, DK) + r(8, 11, 14, 1, '#5F636B'), r(-6, 15, 7, 11, G) + r(-6, 20, 7, 1, '#5F636B') + g('cb-wg2', r(-2, 19, 3, 1, ORG))
    + r(1, 17, 4, 2, DK) + r(0, 17, 1, 1, LG) + g('cb-sk1', r(-1, 15, 1, 1, Y)) + g('cb-sk2', r(1, 14, 1, 1, ORG)) + g('cb-sk3', r(-3, 16, 1, 1, Y))],
  saw1: ['', r(-6, 12, 5, 14, WOOD) + r(-4, 15, 2, 2, B) + r(-4, 20, 2, 2, B)
    + g('cb-dl', r(0, 15, 5, 3, ORG) + r(2, 18, 2, 3, DK) + r(-2, 16, 2, 1, LG) + r(-1, 16, 1, 1, G)) + g('cb-ds', r(-2, 18, 1, 1, CREAM))],
  type1: ['', r(-6, 10, 9, 13, '#2F5E9E') + r(-6, 14, 9, 1, '#4A78B8') + r(-6, 18, 9, 1, '#4A78B8') + r(-3, 10, 1, 13, '#4A78B8')
    + g('cb-p1', r(-5, 12, 6, 1, WH)) + g('cb-p2', r(-5, 12, 1, 8, WH)) + g('cb-p3', r(-5, 19, 6, 1, WH)) + g('cb-pc3', r(2, 13, 1, 5, Y) + r(2, 18, 1, 1, I))],
  paint1: ['', g('cb-brm', r(1, 6, 1, 15, B) + r(-1, 21, 5, 4, WOOD) + r(-1, 21, 5, 1, '#8A5A30')) + g('cb-pf1', r(-4, 24, 1, 1, LG)) + g('cb-pf2', r(-6, 23, 2, 1, LG))],
  gear1: ['', r(-5, 2, 2, 24, Y) + r(-5, 6, 2, 1, '#B8941F') + r(-5, 12, 2, 1, '#B8941F') + r(-5, 18, 2, 1, '#B8941F') + r(-6, 2, 10, 2, Y)
    + g('cb-cab', r(2, 4, 1, 4, G)) + g('cb-blk', r(1, 8, 3, 1, G) + r(0, 9, 5, 4, BR))],
}
const WALKS = new Set(['inst', 'codex', 'think3', 'done2'])

// A take is a 14 s scene, as long as it holds, not one short loop (Praj, 16 Oct): the crab works, breaks for a beat
// at ~5 s with an emote over its shoulder, works on, and takes another beat at ~10 s. The beats move the whole crab
// (its tools stay put); each take draws its own pair from its name. The dozing crab sleeps through.
const BEATS = {
  hop: [[.2, 'translateY(-3px)'], [.4, 'none'], [.6, 'translateY(-3px)'], [.8, 'none']],
  admire: [[.25, 'translateX(2px) rotate(4deg)'], [.75, 'translateX(2px) rotate(4deg)']],
  turn: [[.15, 'scaleX(-1)'], [.8, 'scaleX(-1)']],
  stretch: [[.3, 'scale(1.06,.88)'], [.6, 'scale(.96,1.1)']],
  shimmy: [[.15, 'translateX(-1px)'], [.3, 'translateX(1px)'], [.45, 'translateX(-1px)'], [.6, 'translateX(1px)'], [.75, 'none']],
  tilt: [[.25, 'rotate(-7deg)'], [.75, 'rotate(-7deg)']],
}
const EMOTE = {
  bang: r(4, 1, 2, 5, Y) + r(4, 7, 2, 2, Y),
  note: r(5, 2, 1, 4, WH) + r(3, 5, 3, 2, WH) + r(6, 2, 2, 1, WH),
  spark: r(5, 2, 1, 5, Y) + r(3, 4, 5, 1, Y),
  ask: r(4, 2, 3, 1, DIM) + r(7, 3, 1, 2, DIM) + r(5, 5, 2, 1, DIM) + r(5, 6, 1, 1, DIM) + r(5, 8, 1, 1, DIM),
  love: r(3, 3, 2, 2, PINK) + r(6, 3, 2, 2, PINK) + r(3, 5, 5, 2, PINK) + r(4, 7, 3, 1, PINK) + r(5, 8, 1, 1, PINK),
  sweat: r(5, 3, 1, 1, SKY) + r(4, 4, 3, 2, SKY),
}
const GLUM = new Set(['testf', 'debug', 'dizzy', 'long', 'ask'])
const WINDOW = [[34, 44], [72, 82]]
function scene(mood, key) {
  if (mood === 'doze') return { css: '', wrap: b => b }
  // ponytail: string hash plus one avalanche step; neighbours (think4, think5) otherwise shared their high bits.
  let h = [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = (h ^ (h >>> 16)) >>> 0
  const names = Object.keys(BEATS), faces = (GLUM.has(mood) ? ['sweat', 'ask', 'bang'] : Object.keys(EMOTE))
  const pick = [names[h % 6], names[(h % 6 + 1 + (h >>> 4) % 5) % 6]]
  const face = [faces[(h >>> 8) % faces.length], faces[((h >>> 8) + 1) % faces.length]]
  let css = ''
  WINDOW.forEach(([a, b], i) => {
    const at = (f) => +(a + f * (b - a)).toFixed(1)
    css += `.cb-act${i + 1}{transform-origin:50% 100%;animation:cb-k-${pick[i]}-${i + 1} 14s ease-in-out infinite}`
      + `@keyframes cb-k-${pick[i]}-${i + 1}{0%,${a}%,${b}%,100%{transform:none}${BEATS[pick[i]].map(([f, tf]) => `${at(f)}%{transform:${tf}}`).join('')}}`
      + `.cb-em${i + 1}{opacity:0;animation:cb-e${i + 1} 14s ease-in-out infinite}@keyframes cb-e${i + 1}{0%,${a}%,${b}%,100%{opacity:0}${a + 2}%,${b - 2}%{opacity:1}}`
  })
  return { css, wrap: b => `${g('cb-act1', g('cb-act2', b))}${g('cb-em1', EMOTE[face[0]])}${g('cb-em2', EMOTE[face[1]])}` }
}

// One clock per story. Body settles first; the claw follows .28 s later.
const AUTHORED = new Set(['idle_friday', 'done_friday', 'idle_weekend', 'doze_weekend', 'done_weekend',
  'idle_sundayNight', 'done_sundayNight', 'browse1', 'mcp1', 'plan1', 'skill1', 'sync1', 'ship1'])
function acting(key, extra = '') {
  const anim = (selector, name, frames, timing = 'ease-in-out') =>
    `.cb-authored ${selector}{animation:${name} 14s ${timing} infinite}@keyframes ${name}{${frames}}`
  let css = '.cb-authored .cb-mo{display:none}.cb-authored .cb-all,.cb-authored .cb-ar,.cb-authored .cb-bd,.cb-authored .cb-ey,.cb-authored .cb-pr{animation:none}'
  css += anim('.cb-bd', 'cb-windup', '0%,32%,46%,70%,84%,100%{transform:none}33%,71%{transform:translateY(1px)}35%,44%,73%,82%{transform:translateX(-1px)}')
    + anim('.cb-ar', 'cb-follow', '0%,34%,48%,72%,86%,100%{transform:none}36%,46%,74%,84%{transform:translateY(-2px)}')
    + anim('.cb-ey', 'cb-reaction', '0%,34%,46%,100%{transform:none}36%,44%{transform:translateX(-2px)}72%,82%{transform:translateX(-1px)}')
  if (key.endsWith('_friday') || key.endsWith('_weekend')) css += anim('.cb-sip-mouth', 'cb-sip-mouth', '0%,76%,94%,100%{opacity:0}79%,90%{opacity:1}')
  if (key.endsWith('_friday')) css +=
    anim('.cb-clock-hand', 'cb-five', '0%,20%{transform:rotate(-60deg)}21%,34%{transform:rotate(-30deg)}35%,70%{transform:rotate(-15deg)}72%,100%{transform:rotate(0)}', 'steps(1)')
    + '.cb-clock-hand{transform-origin:50% 100%}'
    + anim('.cb-shades', 'cb-shades-drop', '0%,70%{transform:translateY(-4px);opacity:0}72%,100%{transform:none;opacity:1}')
    + anim('.cb-sip', 'cb-friday-sip', '0%,75%,100%{transform:none}79%,90%{transform:translate(-3px,-1px)}')
    + anim('.cb-briefcase', 'cb-case-toss', '0%,32%{transform:none;opacity:1}33%{transform:translateY(1px);opacity:1}36%{transform:translate(-5px,-4px);opacity:1}44%,100%{transform:translate(-24px,4px);opacity:0}')
  if (key.endsWith('_sundayNight')) css +=
    '.cb-sun-page{transform-origin:50% 0}'
    + anim('.cb-sun-page', 'cb-monday', '0%,32%{transform:scaleY(1)}35%,100%{transform:scaleY(0)}')
    + anim('.cb-ar', 'cb-alarm-reach', '0%,70%,86%,100%{transform:none}72%{transform:translate(1px,2px)}74%,76%{transform:translate(3px,6px)}78%,84%{transform:translateY(2px)}')
    + anim('.cb-sigh', 'cb-sunday-sigh', '0%,45%,55%,100%{opacity:0;transform:none}47%{opacity:1;transform:none}53%{opacity:0;transform:translate(3px,1px)}')
    + anim('.cb-alarm-hand', 'cb-set-alarm', '0%,71%{transform:none}74%,100%{transform:rotate(90deg)}', 'steps(1)')
    + '.cb-alarm{transform-origin:50% 100%}'
    + anim('.cb-alarm', 'cb-ring-once', '0%,77%,84%,100%{transform:none}78%{transform:rotate(-12deg)}80%{transform:rotate(12deg)}82%{transform:rotate(-6deg)}')
  if (key.endsWith('_weekend')) css +=
    '.cb-recline{transform-origin:50% 100%}'
    + anim('.cb-recline', 'cb-chair-lean', '0%,32%,100%{transform:none}33%{transform:translateY(1px)}36%,94%{transform:translate(-2px,0) rotate(-8deg)}')
    + anim('.cb-sip', 'cb-weekend-sip', '0%,70%,100%{transform:none}78%,90%{transform:translate(-3px,-1px)}')
  if (key === 'browse1') css += anim('.cb-scrollbar', 'cb-page-scroll', '0%,34%{transform:none}38%,70%{transform:translateY(4px)}74%,100%{transform:translateY(10px)}')
    + anim('.cb-page-lines', 'cb-page-content', '0%,34%{transform:none}38%,70%{transform:translateY(-1px)}74%,100%{transform:translateY(-2px)}')
  if (key === 'mcp1') for (let i = 1; i <= 3; i++) css += anim(`.cb-socket${i}`, `cb-connect${i}`, `0%,${i === 3 ? 71 : 30 + i * 3}%{opacity:.15}${i === 3 ? 74 : 33 + i * 3}%,100%{opacity:1}`)
  if (key === 'plan1') for (let i = 1; i <= 2; i++) css += anim(`.cb-note${i}`, `cb-pin-note${i}`, `0%,${i === 1 ? 33 : 71}%{opacity:0;transform:translate(3px,2px)}${i === 1 ? 36 : 74}%,100%{opacity:1;transform:none}`)
  if (key === 'skill1') css += '.cb-scroll{transform-origin:50% 0}'
    + anim('.cb-scroll', 'cb-skill-unroll', '0%,32%{transform:scaleY(.15)}38%,100%{transform:scaleY(1)}')
    + anim('.cb-scroll-spark', 'cb-skill-spark', '0%,71%,84%,100%{opacity:0}74%,82%{opacity:1}')
  if (key === 'sync1') css += '.cb-arrows{transform-origin:50% 50%}'
    + anim('.cb-arrows', 'cb-sync-circle', '0%,34%{transform:rotate(0)}40%,70%{transform:rotate(180deg)}76%,100%{transform:rotate(360deg)}')
  if (key === 'ship1') css += anim('.cb-delivery', 'cb-crate-land', '0%,32%{transform:none}40%,100%{transform:translateY(4px)}')
    + '.cb-parachute{transform-origin:50% 100%}'
    + anim('.cb-parachute', 'cb-chute-fold', '0%,70%{transform:none}76%,100%{transform:scaleY(.15)}')
  if (key === 'newYear') css +=
    '.cb-firework{transform-origin:50% 50%}'
    + '.cb-launch .cb-rocket{animation:cb-rocket-rise 5s ease-out 1 both}.cb-launch .cb-firework{animation:cb-firework-burst 5s ease-out 1 both}'
    + '.cb-launch *{animation-delay:inherit!important}'
    + '@keyframes cb-rocket-rise{0%,10%{opacity:0;transform:none}20%{opacity:1;transform:none}35%{opacity:1;transform:translateY(-10px)}36%,100%{opacity:0;transform:translateY(-10px)}}'
    + '@keyframes cb-firework-burst{0%,35%{opacity:0;transform:scale(.1)}40%,55%{opacity:1;transform:scale(.9)}75%,100%{opacity:0;transform:scale(1)}}'
  // No opacity:0 defaults: stills retain the result and every meaningful prop.
  return css + extra + '@media (prefers-reduced-motion:reduce){.cb-authored *{animation:none!important}.cb-authored .cb-sun-page{display:none}.cb-authored .cb-shades{transform:none}}'
}

/** One standalone SVG of the crab acting out take `t` of `mood` (0 is the mood's first look). */
function crabArt(mood, t = 0, season, year, trait) {
  const items = {
    tester: r(8, 11, 6, 4, BLU) + r(17, 11, 6, 4, BLU) + r(14, 12, 3, 1, G),
    builder: r(6, 9, 18, 2, Y) + r(9, 8, 12, 2, Y) + r(14, 8, 2, 2, ORG),
    reader: r(8, 11, 6, 4, I) + r(9, 12, 4, 2, FUR) + r(17, 11, 6, 4, I) + r(18, 12, 4, 2, FUR) + r(14, 12, 3, 1, I),
    surfer: r(6, 10, 2, 7, G) + r(23, 10, 2, 7, G) + r(7, 9, 17, 1, G) + r(24, 8, 1, 3, G) + r(24, 8, 2, 1, BLU),
    manager: '<path d="M10 17 L15 21 L20 17" fill="none" stroke="' + I + '" stroke-width="1"/>' + r(14, 20, 4, 2, Y),
    fixer: r(17, 17, 6, 3, FUR) + r(19, 18, 2, 1, ORG),
  }
  const item = trait && (mood === 'idle' || mood === 'done') && season !== 'christmas' && season !== 'newYear'
    ? `<g class="cb-trait cb-trait-${trait}">${items[trait]}</g>` : ''
  const calendarKey = `${mood}_${season}`
  const calendar = t >= 4 && t <= 10 && TAKE[calendarKey]
  const extra = calendar && t > 4 ? calendarSceneArt(season, t - 4) : undefined
  const key = calendar ? `${calendarKey}${t === 4 ? '' : t - 4}` : t ? `${mood}${t}` : mood
  const entry = extra ? [extra.prop, extra.beside] : (t ? TAKE[key] : LOOK[mood])
  const [prop = '', beside = '', armY = 14] = entry ?? []
  const eyes = mood === 'doze' ? r(9, 14, 2, 1, I) + r(19, 14, 2, 1, I) : r(9, 12, 2, 2, I) + r(19, 12, 2, 2, I)
  const mouth = key === 'idle' ? g('cb-mo', r(13, 17, 4, 3, I)) : ''
  const z = key === 'doze' ? '<text class="cb-z" x="24" y="8">z</text>' : ''
  const hat = season === 'christmas' ? r(11, 9, 10, 1, FUR) + r(12, 7, 8, 2, RED) + r(13, 5, 6, 2, RED) + r(15, 4, 4, 1, RED) + r(19, 4, 2, 2, FUR)
    : season === 'newYear' ? g('cb-party-hat', r(12, 9, 8, 1, Y) + r(13, 7, 6, 2, BLU) + r(14, 5, 4, 2, Y) + r(15, 3, 2, 2, BLU) + r(15, 2, 2, 1, Y)) : ''
  const weekday = !calendar && season && TAKE[calendarKey] ? (season === 'sundayNight' ? r(14, 18, 2, 4, BLU) : SHADES) : ''
  const festive = season === 'newYear' && mood === 'idle' && year ? `<text class="cb-year" x="-5.5" y="5" font-family="sans-serif" font-size="4" fill="${ORG}">${year}</text>`
    : season === 'newYear' && mood === 'done' ? `<g class="cb-launch">${FIREWORK}</g><g class="cb-launch cb-l2">${FIREWORK}</g>` : ''
  const snow = season === 'christmas' && mood === 'idle' ? '<g class="cb-snow">' + r(-4, 8, 1, 1, FUR) + r(25, 10, 1, 1, FUR) + '</g>' : ''
  const authored = !!extra || AUTHORED.has(key) || season === 'newYear' && (mood === 'idle' || mood === 'done')
  const sc = authored ? { css: acting(season === 'newYear' ? 'newYear' : key, extra?.css), wrap: (b) => key.endsWith('_weekend') ? g('cb-recline', b) : b } : scene(mood, key)
  if (snow) sc.css += '.cb-snow{animation:cb-snowfall 3s linear infinite}@keyframes cb-snowfall{to{transform:translateY(16px)}}'
  // The scene's beats join the one style block, ahead of the reduced-motion rule that stills them too.
  return `<svg xmlns="http://www.w3.org/2000/svg" width="38" height="30" viewBox="-6 -2 38 30" shape-rendering="crispEdges">${CSS.replace('@media', `${sc.css}@media`)}`
    + `<g class="cb cb-${key}${authored ? ' cb-authored' : ''}${WALKS.has(key) ? ' cb-walk' : ''}">${beside}${weekday}${festive}${snow}${sc.wrap(`<g class="cb-all"><g class="cb-bd">${r(7, 10, 16, 12, O) + r(3, 14, 4, 4, O)}`
    + `${hat}${item}${g('cb-ey', eyes)}${mouth}${g('cb-ar', r(23, armY, 4, 4, O))}${g('cb-pr', prop)}</g>`
    + `${g('cb-la', r(7, 22, 2, 4, O) + r(17, 22, 2, 4, O))}${g('cb-lb', r(11, 22, 2, 4, O) + r(21, 22, 2, 4, O))}</g>`)}${z}</g></svg>`
}

// The stage (Praj, 12 Oct): the right half of the band, the crab 52×41 inside it. The markup is width="100%" with no
// viewBox, so user units are CSS px and a percentage is the drawn width (live probe 10:58; a numeric width squashed
// the crab). Each mood has a station across it, 0 the stage's left end and 1 its right, beside the prompt; a new look
// scuttles there sideways from the last one's, and some moods roam about their station.

/** Same crab as crabArt, frozen on its first frame (reduced motion or motion switched off). */
function still(svg) { return svg.replace('</style>', '.cb *{animation:none!important}</style>'); }

/** The crab as a data: URI, ready for <img src>. opts: { season, year, still } */
function crabImage(mood, t, opts) {
  opts = opts || {};
  let svg = crabArt(mood, t || 0, opts.season, opts.year);
  if (opts.still) { svg = still(svg); }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

module.exports = { crabArt, crabImage };
