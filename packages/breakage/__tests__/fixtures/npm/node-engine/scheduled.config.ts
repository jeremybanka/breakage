import config from "./config.ts"

export default {
	npm: {
		...config.npm,
		nodeRetirement: { leadDays: 30, resolveEnd: () => "2000-01-01" },
	},
}
