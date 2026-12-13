import { defineConfig } from "vite";

export default defineConfig({
	server: {
		proxy: {
			"^/api(?:\\?|$)": {
				target: "https://iceberg.dawdle.space",
				changeOrigin: true,
				configure(proxy) {
					proxy.on("proxyReq", (request) => {
						request.removeHeader("cookie");
						request.removeHeader("authorization");
					});
					proxy.on("proxyRes", (response) => {
						delete response.headers["set-cookie"];
					});
				},
			},
		},
	},
});
