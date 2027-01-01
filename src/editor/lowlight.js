import { createLowlight, common } from 'lowlight'
import dockerfile from 'highlight.js/lib/languages/dockerfile'
const low = createLowlight(common); low.register({ dockerfile }); low.registerAlias({ javascript: ['jsx'], typescript: ['tsx'], xml: ['html'] })
export default low
