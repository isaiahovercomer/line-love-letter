import { onRequest as __api_video___path___js_onRequest } from "/home/claude/line-love-letter/functions/api/video/[[path]].js"
import { onRequest as __v___path___js_onRequest } from "/home/claude/line-love-letter/functions/v/[[path]].js"

export const routes = [
    {
      routePath: "/api/video/:path*",
      mountPath: "/api/video",
      method: "",
      middlewares: [],
      modules: [__api_video___path___js_onRequest],
    },
  {
      routePath: "/v/:path*",
      mountPath: "/v",
      method: "",
      middlewares: [],
      modules: [__v___path___js_onRequest],
    },
  ]