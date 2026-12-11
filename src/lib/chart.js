import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import zoomPlugin from 'chartjs-plugin-zoom';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, Filler, zoomPlugin);
ChartJS.defaults.color = '#8f98a5';
ChartJS.defaults.font.family = 'Inter, ui-sans-serif, system-ui, sans-serif';
ChartJS.defaults.animation = false;
ChartJS.defaults.devicePixelRatio = 1;

export const chartColors = {
  gold: '#e7bd58',
  green: '#56c9a2',
  red: '#ee777d',
  blue: '#78aef5',
  muted: '#8b94a1',
  grid: 'rgba(255,255,255,.065)',
};