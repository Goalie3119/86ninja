import {defineCliConfig} from 'sanity/cli'
import {PROJECT_ID, DATASET} from './sanity.project'

export default defineCliConfig({
  api: {projectId: PROJECT_ID, dataset: DATASET},
  // The Studio is published at https://dojoglow.sanity.studio
  studioHost: 'dojoglow',
  deployment: {appId: 'o4nud1ix8fjrg5puzqwsp81l', autoUpdates: true},
})
