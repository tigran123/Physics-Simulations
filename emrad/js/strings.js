// Every text of the simulator, in English and in Russian.  A key added to one is added to
// the other: tests/strings.test.js fails otherwise.

export const STRINGS = {
  en: {
    'title': 'Radiation of a Moving Charge',
    'nav.home': 'All simulations',
    'nav.panel': 'Controls',
    'canvas.aria': 'The charge and its electric field. In the first motion, drag to pull the charge.',

    'section.motion': 'Motion',
    'section.show': 'Show',

    'preset.free': 'By hand',
    'preset.uniform': 'Uniform',
    'preset.kink': 'Stop and start',
    'preset.harmonic': 'Oscillation',
    'preset.circular': 'Circle',

    'hint.free': 'Drag anywhere: the charge is pulled toward the pointer. It cannot go faster than light, so pull hard and watch what the field does.',
    'hint.uniform': 'A charge in steady motion does not radiate. Its field travels with it, squeezed toward the plane across the motion. Change the speed, and the change spreads outward at the speed of light.',
    'hint.kink': 'Each stop and each start sends out a shell of bent field lines. Inside the shell the field already belongs to the new motion; outside, the news has not arrived. The shell is the radiation.',
    'hint.harmonic': 'An oscillating charge radiates most across its line of motion and nothing along it. At low speed the waves are sinusoidal; near the speed of light they sharpen into kinks.',
    'hint.circular': 'A charge on a circle is always accelerating, so it always radiates. At high speed the radiation is thrown forward in a narrow beam that sweeps round like a lighthouse: synchrotron radiation.',

    'param.beta': 'Speed, v/c',
    'param.beta.harmonic': 'Greatest speed, v/c',
    'param.tau': 'Time to stop',
    'param.amp': 'Amplitude',
    'param.radius': 'Radius',

    'show.lines': 'Field lines',
    'show.count': 'Number of lines',
    'show.fronts': 'Wavefronts',
    'show.map': 'Field in colour',
    'map.off': 'None',
    'map.rad': 'Radiation',
    'map.e': 'Electric field, strength',
    'map.b': 'Magnetic field',
    'map.s': 'Energy flow',
    'show.gain': 'Brightness',
    'show.arrows': 'Field arrows',
    'show.grid': 'Grid',
    'show.follow': 'Follow the charge',
    'charge': 'Charge',
    'charge.plus': 'positive',
    'charge.minus': 'negative',

    'time.play': 'Run',
    'time.pause': 'Pause',
    'time.step': 'One step',
    'time.reset': 'Start again',
    'time.rate': 'Speed of time',

    'readout.speed': 'v = {v} c',
    'note.nolines': 'No field lines above the speed of light in the medium.',
    'note.nomap': 'This browser has no WebGL 2, so the field cannot be shown in colour.',
  },

  ru: {
    'title': 'Излучение движущегося заряда',
    'nav.home': 'Все симуляции',
    'nav.panel': 'Управление',
    'canvas.aria': 'Заряд и его электрическое поле. В первом режиме заряд можно тянуть указателем.',

    'section.motion': 'Движение',
    'section.show': 'Показывать',

    'preset.free': 'Вручную',
    'preset.uniform': 'Равномерное',
    'preset.kink': 'Стоп и разгон',
    'preset.harmonic': 'Колебания',
    'preset.circular': 'Окружность',

    'hint.free': 'Тяните в любом месте: заряд притягивается к указателю. Быстрее света он двигаться не может — тяните сильнее и смотрите, что происходит с полем.',
    'hint.uniform': 'Равномерно движущийся заряд не излучает. Поле движется вместе с ним, сжатое к плоскости, перпендикулярной движению. Измените скорость — и изменение побежит наружу со скоростью света.',
    'hint.kink': 'Каждая остановка и каждый разгон посылают наружу оболочку из изломанных силовых линий. Внутри оболочки поле уже соответствует новому движению; снаружи весть о нём ещё не дошла. Эта оболочка и есть излучение.',
    'hint.harmonic': 'Колеблющийся заряд излучает сильнее всего поперёк линии колебаний и совсем не излучает вдоль неё. При малой скорости волны синусоидальны; вблизи скорости света они заостряются в изломы.',
    'hint.circular': 'Заряд на окружности всё время ускоряется, а значит, всё время излучает. При большой скорости излучение собирается в узкий луч, направленный вперёд и обегающий круг, как луч маяка: это синхротронное излучение.',

    'param.beta': 'Скорость, v/c',
    'param.beta.harmonic': 'Наибольшая скорость, v/c',
    'param.tau': 'Время остановки',
    'param.amp': 'Амплитуда',
    'param.radius': 'Радиус',

    'show.lines': 'Силовые линии',
    'show.count': 'Число линий',
    'show.fronts': 'Волновые фронты',
    'show.map': 'Поле в цвете',
    'map.off': 'Нет',
    'map.rad': 'Излучение',
    'map.e': 'Электрическое поле, величина',
    'map.b': 'Магнитное поле',
    'map.s': 'Поток энергии',
    'show.gain': 'Яркость',
    'show.arrows': 'Стрелки поля',
    'show.grid': 'Сетка',
    'show.follow': 'Следить за зарядом',
    'charge': 'Заряд',
    'charge.plus': 'положительный',
    'charge.minus': 'отрицательный',

    'time.play': 'Пуск',
    'time.pause': 'Пауза',
    'time.step': 'Один шаг',
    'time.reset': 'Сначала',
    'time.rate': 'Ход времени',

    'readout.speed': 'v = {v} c',
    'note.nolines': 'Выше скорости света в среде силовых линий нет.',
    'note.nomap': 'В этом браузере нет WebGL 2, поэтому показать поле в цвете нельзя.',
  },
};
