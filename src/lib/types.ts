export type Appearance = 'system' | 'light' | 'dark';
export type MaterialsMode = 'basic' | 'full';
export type MaterialFamily = 'pla' | 'petg' | 'tpu' | 'abs' | 'other';

/** Spoolman multi_color_direction. Coaxial is a side-by-side split; longitudinal changes along the length. */
export type MultiColorDirection = 'coaxial' | 'longitudinal';

export type Brand = {
	id: number;
	name: string;
	website: string | null;
	isCustom: boolean;
};

export type Material = {
	id: number;
	name: string;
	family: MaterialFamily;
	basic: boolean;
	isCustom: boolean;
};

export type Color = {
	id: number;
	name: string;
	hex: string;
	brandId: number | null;
	materialId: number | null;
	extruderTemp: number | null;
	extruderTempMin: number | null;
	extruderTempMax: number | null;
	multiColorHexes: string | null;
	multiColorDirection: MultiColorDirection | null;
	isCustom: boolean;
};

export type InventoryItem = {
	id: number;
	brandId: number;
	materialId: number;
	colorId: number;
	brandName: string;
	materialName: string;
	materialFamily: MaterialFamily;
	colorName: string;
	hex: string;
	multiColorHexes: string | null;
	multiColorDirection: MultiColorDirection | null;
	rollWeightG: number;
	rollCount: number;
	lowStockTracking: boolean;
	notes: string;
	extruderTemp: number | null;
	extruderTempMin: number | null;
	extruderTempMax: number | null;
	createdAt: number;
	updatedAt: number;
};

export type PublicSettings = {
	appearance: Appearance;
	materialsMode: MaterialsMode;
	authEnabled: boolean;
};
