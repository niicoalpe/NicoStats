export const MOCK_GOALS = [
  {
    id: 'goal-1',
    title: 'Volumen mensual de distancia',
    metric: 'distance_km',
    period: 'monthly',
    target_value: 45,
    current_value: null, // Se calcula dinámicamente desde sessions si es null
    unit: 'km',
    status: 'active',
    deadline: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
      .toISOString()
      .slice(0, 10),
  },
  {
    id: 'goal-2',
    title: 'Superar pico de velocidad',
    metric: 'max_speed_kmh',
    period: 'all_time',
    target_value: 32.0,
    current_value: null,
    unit: 'km/h',
    status: 'active',
    deadline: null,
  },
  {
    id: 'goal-3',
    title: 'Sprints acumulados este mes',
    metric: 'sprints',
    period: 'monthly',
    target_value: 150,
    current_value: null,
    unit: 'sprints',
    status: 'active',
    deadline: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
      .toISOString()
      .slice(0, 10),
  },
  {
    id: 'goal-4',
    title: 'Constancia: sesiones del mes',
    metric: 'sessions',
    period: 'monthly',
    target_value: 10,
    current_value: null,
    unit: 'sesiones',
    status: 'active',
    deadline: new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)
      .toISOString()
      .slice(0, 10),
  },
];
