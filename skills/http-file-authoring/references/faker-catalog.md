# Faker catalog

Use inside templates as `{{ fake.<module>.<method>() }}`. Samples are for locale `en`.


## airline

- `fake.airline.aircraftType()` — e.g. `regional`
- `fake.airline.airline()` — e.g. `{"name":"Virgin Australia","iataCode":"VA"}`
- `fake.airline.airplane()` — e.g. `{"name":"Douglas DC-9-50","iataTypeCode":"D95"}`
- `fake.airline.airport()` — e.g. `{"name":"Miami International Airport","iataCode":"MIA"}`
- `fake.airline.flightNumber()` — e.g. `2`
- `fake.airline.recordLocator()` — e.g. `BWQTAZ`
- `fake.airline.seat()` — e.g. `30B`

## animal

- `fake.animal.bear()` — e.g. `Asian black bear`
- `fake.animal.bird()` — e.g. `Bufflehead`
- `fake.animal.cat()` — e.g. `Egyptian Mau`
- `fake.animal.cetacean()` — e.g. `Indo-Pacific Hump-backed Dolphin`
- `fake.animal.cow()` — e.g. `Gir`
- `fake.animal.crocodilia()` — e.g. `Chinese Alligator`
- `fake.animal.dog()` — e.g. `Mudi`
- `fake.animal.fish()` — e.g. `Bigeye scad`
- `fake.animal.horse()` — e.g. `Czech Warmblood`
- `fake.animal.insect()` — e.g. `Golden paper wasp`
- `fake.animal.lion()` — e.g. `Masai Lion`
- `fake.animal.petName()` — e.g. `Murphey`
- `fake.animal.rabbit()` — e.g. `Californian`
- `fake.animal.rodent()` — e.g. `Heliophobius`
- `fake.animal.snake()` — e.g. `Moccasin snake`
- `fake.animal.type()` — e.g. `bee`

## book

- `fake.book.author()` — e.g. `Kurt Vonnegut`
- `fake.book.format()` — e.g. `Audiobook`
- `fake.book.genre()` — e.g. `Biography`
- `fake.book.publisher()` — e.g. `University of Minnesota Press`
- `fake.book.series()` — e.g. `Twilight`
- `fake.book.title()` — e.g. `The Prince`

## color

- `fake.color.cmyk()` — e.g. `[0.3,0.09,0.69,0.44]`
- `fake.color.colorByCSSColorSpace()` — e.g. `[0.122,0.4952,0.0343]`
- `fake.color.cssSupportedFunction()` — e.g. `color`
- `fake.color.cssSupportedSpace()` — e.g. `display-p3`
- `fake.color.hsl()` — e.g. `[239,0.31,0.52]`
- `fake.color.human()` — e.g. `orange`
- `fake.color.hwb()` — e.g. `[66,0.97,0.78]`
- `fake.color.lab()` — e.g. `[0.939499,78.9655,19.58]`
- `fake.color.lch()` — e.g. `[0.921875,20.3,45]`
- `fake.color.rgb()` — e.g. `#0785c7`
- `fake.color.space()` — e.g. `Display-P3`

## commerce

- `fake.commerce.department()` — e.g. `Home`
- `fake.commerce.isbn()` — e.g. `978-0-8097-1087-4`
- `fake.commerce.price()` — e.g. `729.29`
- `fake.commerce.product()` — e.g. `Computer`
- `fake.commerce.productAdjective()` — e.g. `Elegant`
- `fake.commerce.productDescription()` — e.g. `The Linda Chips is the latest in a series of gaseous prod...`
- `fake.commerce.productMaterial()` — e.g. `Steel`
- `fake.commerce.productName()` — e.g. `Incredible Bamboo Sausages`

## company

- `fake.company.buzzAdjective()` — e.g. `seamless`
- `fake.company.buzzNoun()` — e.g. `mindshare`
- `fake.company.buzzPhrase()` — e.g. `seize intuitive methodologies`
- `fake.company.buzzVerb()` — e.g. `grow`
- `fake.company.catchPhrase()` — e.g. `Advanced bottom-line algorithm`
- `fake.company.catchPhraseAdjective()` — e.g. `Profit-focused`
- `fake.company.catchPhraseDescriptor()` — e.g. `eco-centric`
- `fake.company.catchPhraseNoun()` — e.g. `instruction set`
- `fake.company.name()` — e.g. `Franey, Jenkins and Roob`

## database

- `fake.database.collation()` — e.g. `ascii_general_ci`
- `fake.database.column()` — e.g. `category`
- `fake.database.engine()` — e.g. `BLACKHOLE`
- `fake.database.mongodbObjectId()` — e.g. `3ebddb4dbbd6259bc0b9427e`
- `fake.database.type()` — e.g. `decimal`

## datatype

- `fake.datatype.boolean()` — e.g. `false`

## date

- `fake.date.anytime()` — e.g. `"2027-05-08T20:57:53.199Z"`
- `fake.date.between()`
- `fake.date.betweens()`
- `fake.date.birthdate()` — e.g. `"1968-11-08T18:53:03.253Z"`
- `fake.date.future()` — e.g. `"2027-12-01T08:53:01.219Z"`
- `fake.date.month()` — e.g. `September`
- `fake.date.past()` — e.g. `"2026-03-13T13:41:07.659Z"`
- `fake.date.recent()` — e.g. `"2026-12-11T04:00:23.204Z"`
- `fake.date.soon()` — e.g. `"2026-12-11T23:17:38.015Z"`
- `fake.date.timeZone()` — e.g. `America/Indiana/Petersburg`
- `fake.date.weekday()` — e.g. `Friday`

## finance

- `fake.finance.accountName()` — e.g. `Investment Account`
- `fake.finance.accountNumber()` — e.g. `50292149`
- `fake.finance.amount()` — e.g. `242.05`
- `fake.finance.bic()` — e.g. `TGSJMZMJ`
- `fake.finance.bitcoinAddress()` — e.g. `1jb3AF1veDbGoW8k7VSfEPywf6UUCkmJU`
- `fake.finance.creditCardCVV()` — e.g. `876`
- `fake.finance.creditCardIssuer()` — e.g. `american_express`
- `fake.finance.creditCardNumber()` — e.g. `3760-160156-62721`
- `fake.finance.currency()` — e.g. `{"name":"Quetzal","code":"GTQ","symbol":"Q","numericCode"...`
- `fake.finance.currencyCode()` — e.g. `SCR`
- `fake.finance.currencyName()` — e.g. `Balboa`
- `fake.finance.currencyNumericCode()` — e.g. `776`
- `fake.finance.currencySymbol()` — e.g. `S/.`
- `fake.finance.ethereumAddress()` — e.g. `0xc2855f8ddbbca4f60e3eee80e9ffc68c63cefc2d`
- `fake.finance.iban()` — e.g. `VG06DNWT7289567300501041`
- `fake.finance.litecoinAddress()` — e.g. `3dC53wxCJYvjNgr52XQGpbafxHEhXJ`
- `fake.finance.maskedNumber()` — e.g. `(...5642)`
- `fake.finance.pin()` — e.g. `3701`
- `fake.finance.routingNumber()` — e.g. `008740443`
- `fake.finance.transactionDescription()` — e.g. `A invoice of IRR 615.85 occurred at Bayer Inc using a car...`
- `fake.finance.transactionType()` — e.g. `payment`

## food

- `fake.food.adjective()` — e.g. `tender`
- `fake.food.description()` — e.g. `Fresh oyster sauce with a pinch of korma, topped by a car...`
- `fake.food.dish()` — e.g. `Sushi`
- `fake.food.ethnicCategory()` — e.g. `Caribbean`
- `fake.food.fruit()` — e.g. `banana`
- `fake.food.ingredient()` — e.g. `beetroot`
- `fake.food.meat()` — e.g. `beef`
- `fake.food.spice()` — e.g. `arrowroot`
- `fake.food.vegetable()` — e.g. `onion`

## git

- `fake.git.branch()` — e.g. `application-copy`
- `fake.git.commitDate()` — e.g. `Fri Dec 11 12:20:57 2026 -1100`
- `fake.git.commitEntry()` — e.g. `commit 62fddab63abf98b7ec9aa2dbc7d80d27eecd967e
Author: ...`
- `fake.git.commitMessage()` — e.g. `quantify optical application`
- `fake.git.commitSha()` — e.g. `1f88befa81bc9d2a0a122eacf86d4f0f0dbf1cfb`

## hacker

- `fake.hacker.abbreviation()` — e.g. `SCSI`
- `fake.hacker.adjective()` — e.g. `optical`
- `fake.hacker.ingverb()` — e.g. `hacking`
- `fake.hacker.noun()` — e.g. `monitor`
- `fake.hacker.phrase()` — e.g. `Use the 1080p USB system, then you can index the digital ...`
- `fake.hacker.verb()` — e.g. `override`

## image

- `fake.image.avatar()` — e.g. `https://cdn.jsdelivr.net/gh/faker-js/assets-person-portra...`
- `fake.image.avatarGitHub()` — e.g. `https://avatars.githubusercontent.com/u/35335223`
- `fake.image.avatarLegacy()` — e.g. `https://cloudflare-ipfs.com/ipfs/Qmd3W5DuhgHirLHGVixi6V76...`
- `fake.image.dataUri()` — e.g. `data:image/svg+xml;charset=UTF-8,%3Csvg%20xmlns%3D%22http...`
- `fake.image.personPortrait()` — e.g. `https://cdn.jsdelivr.net/gh/faker-js/assets-person-portra...`
- `fake.image.url()` — e.g. `https://picsum.photos/seed/VR21nOZ/3799/2903`
- `fake.image.urlLoremFlickr()` — e.g. `https://loremflickr.com/602/2376?lock=3430759839984595`
- `fake.image.urlPicsumPhotos()` — e.g. `https://picsum.photos/seed/g3ROZZy/3879/3368?blur=5`
- `fake.image.urlPlaceholder()` — e.g. `https://via.placeholder.com/2692x3307/c592ed/5ed72e.jpg?t...`

## internet

- `fake.internet.color()` — e.g. `#464870`
- `fake.internet.displayName()` — e.g. `Guido_Barrows62`
- `fake.internet.domainName()` — e.g. `early-challenge.biz`
- `fake.internet.domainSuffix()` — e.g. `info`
- `fake.internet.domainWord()` — e.g. `overcooked-grandson`
- `fake.internet.email()` — e.g. `Stuart_Larkin@hotmail.com`
- `fake.internet.emoji()` — e.g. `🟠`
- `fake.internet.exampleEmail()` — e.g. `Tiffany.Gerlach@example.com`
- `fake.internet.httpMethod()` — e.g. `POST`
- `fake.internet.httpStatusCode()` — e.g. `406`
- `fake.internet.ip()` — e.g. `32.254.66.238`
- `fake.internet.ipv4()` — e.g. `32.199.156.178`
- `fake.internet.ipv6()` — e.g. `33e4:7dae:3403:6312:a48b:f0bd:1de1:6ba4`
- `fake.internet.jwt()` — e.g. `eyJhbGciOiJIUzM4NCIsInR5cCI6IkpXVCJ9.eyJpYXQiOjE3OTY5MzY3...`
- `fake.internet.jwtAlgorithm()` — e.g. `RS512`
- `fake.internet.mac()` — e.g. `96:7f:29:89:0d:e9`
- `fake.internet.password()` — e.g. `cxdWZIfyxKpxsRY`
- `fake.internet.port()` — e.g. `26149`
- `fake.internet.protocol()` — e.g. `http`
- `fake.internet.url()` — e.g. `https://stingy-accelerator.info/`
- `fake.internet.userAgent()` — e.g. `Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:106.0) G...`
- `fake.internet.userName()` — e.g. `Ezra.Rippin`
- `fake.internet.username()` — e.g. `Brooks.Kuphal`

## location

- `fake.location.buildingNumber()` — e.g. `6061`
- `fake.location.cardinalDirection()` — e.g. `West`
- `fake.location.city()` — e.g. `South Arvidworth`
- `fake.location.continent()` — e.g. `Australia`
- `fake.location.country()` — e.g. `Montenegro`
- `fake.location.countryCode()` — e.g. `BA`
- `fake.location.county()` — e.g. `Merseyside`
- `fake.location.direction()` — e.g. `East`
- `fake.location.language()` — e.g. `{"name":"Kyrgyz","alpha2":"ky","alpha3":"kir"}`
- `fake.location.latitude()` — e.g. `-53.0749`
- `fake.location.longitude()` — e.g. `-111.3525`
- `fake.location.nearbyGPSCoordinate()` — e.g. `[-83.4211,-10.0559]`
- `fake.location.ordinalDirection()` — e.g. `Southeast`
- `fake.location.secondaryAddress()` — e.g. `Apt. 745`
- `fake.location.state()` — e.g. `Minnesota`
- `fake.location.street()` — e.g. `MacGyver Crest`
- `fake.location.streetAddress()` — e.g. `89326 Balistreri Crest`
- `fake.location.timeZone()` — e.g. `Atlantic/St_Helena`
- `fake.location.zipCode()` — e.g. `02260-1716`

## lorem

- `fake.lorem.lines()` — e.g. `Carcer suppono umbra.
Crux sordeo bardus clarus vel abund...`
- `fake.lorem.paragraph()` — e.g. `Nostrum curis vapulus totidem. Caveo crastinus officia ce...`
- `fake.lorem.paragraphs()` — e.g. `Depono varius thesaurus currus acerbitas censura id recus...`
- `fake.lorem.sentence()` — e.g. `Deputo sto dapifer caritas totus thermae sub cernuus.`
- `fake.lorem.sentences()` — e.g. `Aliqua vero approbo virga decumbo. Id uterque synagoga ti...`
- `fake.lorem.slug()` — e.g. `volup-vinco-demitto`
- `fake.lorem.text()` — e.g. `Tricesimus adfectus patior calculus animi.
Subito confort...`
- `fake.lorem.word()` — e.g. `denego`
- `fake.lorem.words()` — e.g. `quis uterque vorax`

## music

- `fake.music.album()` — e.g. `Sounds Of Silence`
- `fake.music.artist()` — e.g. `Jonas Blue`
- `fake.music.genre()` — e.g. `Hard Dance`
- `fake.music.songName()` — e.g. `Spirit in the Sky`

## number

- `fake.number.bigInt()` — e.g. `132220094362970`
- `fake.number.binary()` — e.g. `0`
- `fake.number.float()` — e.g. `0.8791183075621647`
- `fake.number.hex()` — e.g. `f`
- `fake.number.int()` — e.g. `4209978543794640`
- `fake.number.octal()` — e.g. `4`
- `fake.number.romanNumeral()` — e.g. `DCLXVIII`

## person

- `fake.person.bio()` — e.g. `typeface junkie, model 🌓`
- `fake.person.firstName()` — e.g. `Charles`
- `fake.person.fullName()` — e.g. `Courtney Heller`
- `fake.person.gender()` — e.g. `Two-spirit`
- `fake.person.jobArea()` — e.g. `Accountability`
- `fake.person.jobDescriptor()` — e.g. `Chief`
- `fake.person.jobTitle()` — e.g. `Principal Directives Coordinator`
- `fake.person.jobType()` — e.g. `Producer`
- `fake.person.lastName()` — e.g. `Cremin`
- `fake.person.middleName()` — e.g. `River`
- `fake.person.prefix()` — e.g. `Miss`
- `fake.person.sex()` — e.g. `female`
- `fake.person.sexType()` — e.g. `male`
- `fake.person.suffix()` — e.g. `V`
- `fake.person.zodiacSign()` — e.g. `Leo`

## phone

- `fake.phone.imei()` — e.g. `08-218988-650432-5`
- `fake.phone.number()` — e.g. `502.708.4458 x3652`

## science

- `fake.science.chemicalElement()` — e.g. `{"symbol":"Rf","name":"Rutherfordium","atomicNumber":104}`
- `fake.science.unit()` — e.g. `{"name":"farad","symbol":"F"}`

## string

- `fake.string.alpha()` — e.g. `I`
- `fake.string.alphanumeric()` — e.g. `Q`
- `fake.string.binary()` — e.g. `0b1`
- `fake.string.fromCharacters()`
- `fake.string.hexadecimal()` — e.g. `0xf`
- `fake.string.nanoid()` — e.g. `HC9SPk9P0C-DMLXD6Gi4l`
- `fake.string.numeric()` — e.g. `6`
- `fake.string.octal()` — e.g. `0o0`
- `fake.string.sample()` — e.g. `r{{f-g##?N`
- `fake.string.symbol()` — e.g. `]`
- `fake.string.ulid()` — e.g. `01M9JXJBA5NE8ZDE5SP72NM8Y4`
- `fake.string.uuid()` — e.g. `6f6a64f6-e330-4a5d-87f2-dccdca20e9c7`

## system

- `fake.system.commonFileExt()` — e.g. `m2a`
- `fake.system.commonFileName()` — e.g. `yum_elver.mpg4`
- `fake.system.commonFileType()` — e.g. `text`
- `fake.system.cron()` — e.g. `* * * 3 SUN`
- `fake.system.directoryPath()` — e.g. `/etc`
- `fake.system.fileExt()` — e.g. `ods`
- `fake.system.fileName()` — e.g. `countess.dll`
- `fake.system.filePath()` — e.g. `/etc/defaults/pish_provided.html`
- `fake.system.fileType()` — e.g. `font`
- `fake.system.mimeType()` — e.g. `font/ttf`
- `fake.system.networkInterface()` — e.g. `wlx1032d3f52ca7`
- `fake.system.semver()` — e.g. `5.15.4`

## vehicle

- `fake.vehicle.bicycle()` — e.g. `Tricycle`
- `fake.vehicle.color()` — e.g. `yellow`
- `fake.vehicle.fuel()` — e.g. `Gasoline`
- `fake.vehicle.manufacturer()` — e.g. `Citroën`
- `fake.vehicle.model()` — e.g. `Mercielago`
- `fake.vehicle.type()` — e.g. `Cargo Van`
- `fake.vehicle.vehicle()` — e.g. `Audi Challenger`
- `fake.vehicle.vin()` — e.g. `FVPREBCZ1VPE74894`
- `fake.vehicle.vrm()` — e.g. `HP92QQT`

## word

- `fake.word.adjective()` — e.g. `competent`
- `fake.word.adverb()` — e.g. `selfishly`
- `fake.word.conjunction()` — e.g. `who`
- `fake.word.interjection()` — e.g. `boohoo`
- `fake.word.noun()` — e.g. `descendant`
- `fake.word.preposition()` — e.g. `with`
- `fake.word.sample()` — e.g. `minister`
- `fake.word.verb()` — e.g. `furlough`
- `fake.word.words()` — e.g. `save nervously`
