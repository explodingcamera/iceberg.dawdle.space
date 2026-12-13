export interface ChartOptions {
	provider?: string;
	user: string;
	mode: string;
	period: string;
	amount: string;
	selection?: string;
	exclude?: string;
	filter?: boolean;
	title_language?: string;
	separate_seasons?: boolean;
	include_movies?: boolean;
	include_specials?: boolean;
	include_ovas?: boolean;
	border_color: string;
	border_width: string;
	hide_outer_border: boolean;
	hide_tier_dividers: boolean;
	show_tier_labels: boolean;
}

export interface PopularEntry {
	label: string;
	popularity: number;
	url: string;
}

export interface ChartEntry {
	label: string;
	tier: number;
	url: string;
}
