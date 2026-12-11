// import Vue from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'

import Search from './views/Search/index.vue'
import SongList from './views/songList/List/index.vue'
import SongListDetail from './views/songList/Detail/index.vue'
import Leaderboard from './views/Leaderboard/index.vue'
import List from './views/List/index.vue'
import Download from './views/Download/index.vue'
import Setting from './views/Setting/index.vue'


const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/search',
      name: 'Search',
      component: Search,
      meta: {
        name: 'Search',
      },
    },
    {
      path: '/songList/list',
      name: 'SongList',
      component: SongList,
      meta: {
        name: 'SongList',
      },
    },
    {
      path: '/songList/detail',
      name: 'SongListDetail',
      component: SongListDetail,
      meta: {
        name: 'SongList',
      },
    },
    {
      path: '/leaderboard',
      name: 'Leaderboard',
      component: Leaderboard,
      meta: {
        name: 'Leaderboard',
      },
    },
    {
      path: '/list',
      name: 'List',
      component: List,
      meta: {
        name: 'List',
      },
    },
    {
      path: '/download',
      name: 'Download',
      component: Download,
      meta: {
        name: 'Download',
      },
    },
    {
      path: '/setting',
      name: 'Setting',
      component: Setting,
      meta: {
        name: 'Setting',
      },
    },
    {
      path: '/glass-demo',
      name: 'GlassDemo',
      component: () => import('./views/GlassDemo/index.vue'),
      meta: {
        name: 'GlassDemo',
      },
    },
    { path: '/:pathMatch(.*)*', redirect: '/search' },
  ],
  linkActiveClass: 'active-link',
  linkExactActiveClass: 'exact-active-link',
})


export default router
