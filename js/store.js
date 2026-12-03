// 從逐字稿生成器的 store.js 縮減：這裏只需要文件顏色（綱目黑、經文暗紅）
import { VERSE_COLOR } from './verse-color.js';
const S = { colors: { outline: '#000000', verse: VERSE_COLOR, transcript: '#1F3A68' } };
export const settings = { get: () => S };
