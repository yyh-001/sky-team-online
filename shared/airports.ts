import type { AirportScenario } from './types';

export const DEFAULT_SCENARIO_ID = 'yul';

export const AIRPORT_SCENARIOS: AirportScenario[] = [
  {
    id: 'yul',
    code: 'YUL',
    name: 'Montréal–Trudeau',
    nameZh: '蒙特利尔特鲁多国际机场',
    cityZh: '蒙特利尔',
    difficulty: 1,
    descriptionZh:
      '标准进近训练航线。无极端气象干扰，熟悉轴线平衡、航道清空与着陆配置的最佳起点。',
    approachTraffic: [0, 0, 1, 2, 1, 3, 2],
    modules: {},
  },
  {
    id: 'lhr',
    code: 'LHR',
    name: 'London Heathrow',
    nameZh: '伦敦希思罗国际机场',
    cityZh: '伦敦',
    difficulty: 2,
    descriptionZh:
      '欧洲最繁忙的枢纽机场。密集的进近交通要求机长与副机长高效协同使用无线电清空前方航道。',
    approachTraffic: [0, 1, 2, 2, 3, 2, 2],
    modules: {},
  },
  {
    id: 'hnd',
    code: 'HND',
    name: 'Tokyo Haneda',
    nameZh: '东京羽田国际机场',
    cityZh: '东京',
    difficulty: 2,
    descriptionZh:
      '东京湾海风走廊。每回合结束时横风会偏移机身轴线，需要提前预留姿态余量以防失速侧翻。',
    approachTraffic: [0, 0, 1, 2, 2, 2, 2],
    modules: {
      wind: [0, 1, -1, 1, -1, 1, 0],
    },
  },
  {
    id: 'osl',
    code: 'OSL',
    name: 'Oslo Gardermoen',
    nameZh: '奥斯陆加勒穆恩机场',
    cityZh: '奥斯陆',
    difficulty: 3,
    descriptionZh:
      '北欧燃油告急航线。引擎推力与每回合燃油泄漏都会消耗油量，必须精打细算控制航速。',
    approachTraffic: [0, 0, 1, 2, 1, 2, 2],
    modules: {
      kerosene: {
        start: 42,
        leakPerRound: 1,
      },
    },
  },
  {
    id: 'kef',
    code: 'KEF',
    name: 'Reykjavík Keflavík',
    nameZh: '雷克雅未克凯夫拉维克机场',
    cityZh: '雷克雅未克',
    difficulty: 4,
    descriptionZh:
      '北大西洋极地航线。持续横风叠加结冰跑道（最终有效刹停阈值 -1），务必尽早部署全部刹车系统。',
    approachTraffic: [0, 0, 1, 2, 2, 2, 2],
    modules: {
      iceBrakes: true,
      wind: [0, -1, 1, -1, 1, -1, 0],
    },
  },
  {
    id: 'pbh',
    code: 'PBH',
    name: 'Paro International',
    nameZh: '帕罗国际机场',
    cityZh: '不丹帕罗',
    difficulty: 5,
    descriptionZh:
      '全球最具挑战性的喜马拉雅山谷进近。密集航道交通、山谷乱流横风与有限燃油三重极限考验。',
    approachTraffic: [0, 1, 2, 2, 2, 3, 2],
    modules: {
      wind: [0, 1, -1, 1, -1, 1, 0],
      kerosene: {
        start: 46,
        leakPerRound: 1,
      },
    },
  },
];

export function findScenarioById(id: string): AirportScenario | undefined {
  return AIRPORT_SCENARIOS.find((s) => s.id === id);
}

export function getScenarioById(id: string): AirportScenario {
  return findScenarioById(id) ?? AIRPORT_SCENARIOS[0];
}
