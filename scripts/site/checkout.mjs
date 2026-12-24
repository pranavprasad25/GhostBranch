export function checkoutPages(page) {
  // Give the storefront the website's night theme while retaining the coupon
  // fixture, interaction targets, response and assertion from the shipped demo.
  const fixture = page.replace('</style>', `
    body {background:#141421;color:#f7f7fc;font-family:Arial,sans-serif}
    main {width:100%;margin:0;padding:24px 32px}
    header {display:none} article {padding:0;border:0;background:none}
    h1 {font-size:28px;letter-spacing:-.7px} small {color:#c9b7ff}
    section {gap:24px;margin:0 0 20px} p {color:#abaabd;font-size:17px}
    section strong {font-size:19px} button,input {padding:10px 16px;height:49px;border-radius:7px}
    input,#open {color:#f1f0ff;background:#202032;border:1px solid #424257}
    input:focus {outline:1px solid #af9cff} input::placeholder {color:#aaaabd}
    footer {border-color:#343448;margin-top:21px;padding-top:16px}
    #note {color:#71dcaf;font-size:15px} output {font-size:33px}
    svg {width:174px;height:130px}
    </style>`)
    .replace('#fc693e', '#906adb').replace('#993449', '#462d82').replace('#192f3a', '#1c1638')
    .replace('<circle cx="39"', '<image href="sky.png" width="145" height="150" preserveAspectRatio="xMaxYMid slice" style="image-rendering:pixelated"/><circle cx="39"')
    .replace('y="19" fill="#32252b"', 'y="19" fill="#ffffff"').replace('Limited orange pressing', 'Limited edition vinyl')
    .replace('#222127', '#08080e').replace('#474548', '#41415a')
  const styled = fixture.replace('#08775e', '#6741cf')
  return [fixture, styled, styled.replace('data.percent', 'data.discount')]
}
