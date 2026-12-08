// Real drawings that should be accepted, traced from phone screenshots
// (pixel coordinates on a pad 680 px wide at (110, 680); converted to the 109-unit grid).
import type { Pt } from './strokes';

const px = (pts: [number, number][]): Pt[] => {
  const out: Pt[] = [];
  // Interpolate so each stroke has many points, like a real pointer trace.
  for (let i = 0; i < pts.length - 1; i++)
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      out.push({ x: ((pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t) - 110) / 6.24, y: ((pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t) - 680) / 6.24 });
    }
  const [x, y] = pts[pts.length - 1];
  out.push({ x: (x - 110) / 6.24, y: (y - 680) / 6.24 });
  return out;
};

/** A closed loop (a ゜), as an ellipse in pixels. */
const loop = (cx: number, cy: number, rx: number, ry: number): Pt[] =>
  px(Array.from({ length: 13 }, (_, i): [number, number] => [cx + rx * Math.cos((i / 12) * 2 * Math.PI), cy + ry * Math.sin((i / 12) * 2 * Math.PI)]));

export const USER_SAMPLES: { char: string; strokes: Pt[][] }[] = [
  {
    char: 'ど',
    strokes: [
      px([[325, 880], [350, 910], [370, 945], [385, 985], [402, 1000]]),
      px([[455, 970], [420, 1005], [380, 1045], [355, 1080], [352, 1110], [380, 1135], [430, 1152], [495, 1160]]),
      px([[578, 825], [582, 870], [588, 925]]),
      px([[645, 830], [650, 870], [655, 905]]),
    ],
  },
  {
    char: 'で',
    strokes: [
      px([[310, 965], [380, 950], [440, 935], [485, 925], [440, 985], [400, 1040], [380, 1090], [385, 1150], [410, 1210], [440, 1255], [465, 1275]]),
      px([[575, 870], [588, 893], [600, 915]]),
      px([[628, 855], [640, 890], [650, 925]]),
    ],
  },
  {
    char: 'が',
    strokes: [
      px([[260, 1050], [300, 1035], [360, 1025], [400, 1030], [430, 1060], [440, 1100], [425, 1150], [400, 1190], [375, 1210], [345, 1215]]),
      px([[460, 940], [430, 1010], [390, 1080], [350, 1130], [310, 1160]]),
      px([[465, 1035], [520, 1050], [560, 1080], [580, 1120]]),
      px([[560, 940], [585, 955], [610, 970]]),
      px([[620, 905], [645, 922], [665, 945]]),
    ],
  },
  {
    // Last stroke written as an L rather than a short diagonal.
    char: 'ポ',
    strokes: [
      px([[345, 1018], [440, 1008], [525, 1000]]),
      px([[447, 950], [448, 1080], [450, 1215]]),
      px([[400, 1055], [372, 1080], [358, 1110], [362, 1140], [370, 1165]]),
      px([[510, 1080], [512, 1115], [520, 1140], [545, 1158], [585, 1155]]),
      loop(642, 932, 38, 26),
    ],
  },
];

/** Real drawings of a different kana that were once wrongly accepted as `char`. */
export const USER_WRONG: { char: string; drawn: string; strokes: Pt[][] }[] = [
  {
    // セ: one rising stroke that hooks down, with nothing crossing it.
    char: 'せ',
    drawn: 'セ',
    strokes: [
      px([[410, 995], [405, 1130], [410, 1230], [440, 1285], [490, 1295], [535, 1290]]),
      px([[330, 1185], [420, 1100], [500, 1030], [550, 990], [555, 1000], [530, 1060], [505, 1120], [490, 1170]]),
    ],
  },
  {
    // ぜ: the right stroke crosses the horizontal instead of hanging from its end.
    char: 'ゼ',
    drawn: 'ぜ',
    strokes: [
      px([[325, 1095], [450, 1080], [560, 1045]]),
      px([[520, 985], [515, 1060], [535, 1155]]),
      px([[420, 1050], [400, 1110], [415, 1180], [460, 1235], [520, 1262], [570, 1250]]),
      px([[670, 940], [690, 965]]),
      px([[720, 935], [700, 975]]),
    ],
  },
  {
    // ぜ: the right stroke only just reaches above the horizontal, close to the bending stroke.
    char: 'ゼ',
    drawn: 'ぜ',
    strokes: [
      px([[338, 1075], [400, 1050], [470, 1028], [540, 1010], [575, 1000]]),
      px([[505, 990], [498, 1040], [495, 1105]]),
      px([[465, 995], [432, 1060], [412, 1130], [420, 1180], [458, 1213], [510, 1220], [565, 1200]]),
      px([[640, 945], [641, 1000]]),
      px([[695, 950], [698, 1010]]),
    ],
  },
];
