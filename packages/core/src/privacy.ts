import type { Lang } from './types';

/** When the text below last said something new; shown with it. */
export const PRIVACY_DATE = '2027-01-01';

/**
 * What is kept about people, in plain words. It has to stay true: whoever makes the app keep, show or send something
 * new changes this in the same commit.
 */
export const PRIVACY: Record<Lang, Array<{ title: string; lines: string[] }>> = {
  zh: [
    {
      title: '会存什么',
      lines: [
        '邮箱：只用来登录。家人看不到你的邮箱，只看到你填的称呼。',
        '家里的内容：库存、菜谱、菜单、购物清单、做过的菜、家庭设置，还有每个人记的份量。',
        '你主动发来的：反馈和截图，还有投稿到「探索」的菜。',
        '报错记录：哪一步出了错、报错内容、App 版本、语言、屏幕大小和浏览器型号。发送前会去掉邮箱、验证码和中文内容（菜名、食材名）。没登录或用本地演示时出错也会记；登录后出的错会带上账号编号，用来分清是一个人还是很多人遇到。',
      ],
    },
    {
      title: '谁能看到',
      lines: [
        '家里的内容：同一个家庭的人都能看到、能修改。别的家庭看不到。',
        '投稿的菜：审核通过后，所有人都能在「探索」里看到，署名由你决定。',
        '开发者：能看到反馈、投稿和报错记录。开发者也有数据库的管理权限，只在修问题或你要求时才会看家里的内容。',
      ],
    },
    {
      title: '不会做什么',
      lines: ['没有广告，不卖数据，也没有第三方统计。', '拍的小票只在你的手机上识别，照片不会上传。'],
    },
    {
      title: '存在哪里',
      lines: [
        '数据存在 Supabase 的服务器上，网页放在 GitHub Pages，验证码由邮件服务商发送。和所有网站一样，这些公司能看到你的 IP 地址。',
        '你的设备上也会留一份，没网时才能用。退出登录就会删掉，还没同步的改动除外。',
      ],
    },
    {
      title: '怎么删除',
      lines: [
        '在「家庭」页最下面点「删除账号」，马上生效，找不回来。',
        '只有你一个人的家庭会整个删掉；和别人共用的家庭会留给他们。你的反馈和投稿也会一起删掉，别的家庭已经加进自己菜谱的那份除外。',
        '报错记录最多留 90 天。删除账号后，它们就和你没有关系了。',
      ],
    },
    { title: '有疑问', lines: ['点 App 右上角的「反馈」，或者到 github.com/jiangcl00/cooktell/issues 留言。这份说明有变化时，会更新上面的日期。'] },
  ],
  en: [
    {
      title: 'What is stored',
      lines: [
        'Your email address, only for signing in. Your family sees the name you chose, not the address.',
        'What your family enters: stock, recipes, menus, shopping lists, dishes cooked, family settings, and how much each person ate.',
        'What you send: feedback and screenshots, and dishes you submit to Explore.',
        'Error records: what failed, the error text, app version, language, screen size and browser. Email addresses, codes and anything written in Chinese (dish and food names) are removed before sending. Errors while signed out or in the local demo are recorded too; those while signed in carry your account id, to tell one person\'s trouble from everybody\'s.',
      ],
    },
    {
      title: 'Who can see it',
      lines: [
        'What your family enters can be seen and changed by everyone in that family, and by no other family.',
        'Submitted dishes can be seen by everyone in Explore once approved, under the name you choose.',
        'The developer sees feedback, submissions and error records. The developer also administers the database, and looks at a family\'s content only to fix a problem or when you ask.',
      ],
    },
    {
      title: 'What does not happen',
      lines: ['No ads, no selling of data, no third-party analytics.', 'Receipt photos are read on your phone and never uploaded.'],
    },
    {
      title: 'Where it is',
      lines: [
        'The data is on servers run by Supabase, the website on GitHub Pages, and sign-in codes go out through an email provider. As with any website, these companies can see your IP address.',
        'Your device keeps a copy so the app works offline. Signing out removes it, except for changes that have not synced yet.',
      ],
    },
    {
      title: 'How to delete it',
      lines: [
        'Tap "Delete account" at the bottom of the Family page. It takes effect at once and cannot be undone.',
        'Families with nobody else in them are deleted completely; families you share stay with the others. Your feedback and submitted dishes are deleted too, except copies other families already added to their recipes.',
        'Error records are kept for up to 90 days. Once your account is deleted they no longer lead to you.',
      ],
    },
    { title: 'Questions', lines: ['Use "Feedback" at the top of the app, or write at github.com/jiangcl00/cooktell/issues. When this text changes, so does the date above.'] },
  ],
};
