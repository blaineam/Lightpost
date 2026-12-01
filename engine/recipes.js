// More layout families, one recipe per line. Columns after the name, base look
// and tags are the parts in this order ("." keeps the plain version):
//   opening header headings frames cards rhythm buttons texture voice split gallery quotes footer

export const COLUMNS = ['opening', 'header', 'headings', 'frames', 'cards', 'rhythm', 'buttons', 'texture', 'voice', 'split', 'gallery', 'quotes', 'footer'];

export const RECIPES = `
Alcove       | soft    | calm minimal beauty        | letter    airy  flanked  circle  .        generous capsule  .         quiet    narrow  spaced    statement quiet
Anthology    | paper   | writing editorial          | masthead  big   ruled    mat     list     hairline link     .         .        panel   .         marked    aligned
Arbor        | warm    | food wellness              | offset    .     left     arch    topline  sheets   capsule  sunrise   .        wide    portraits bubble    panel
Ballast      | crisp   | trades business            | inverse   solid numbered edge    joined   heavy    square   .         capitals panel   seamless  marked    capped
Bandstand    | bold    | music events               | billboard solid tab      block   tilted   .        offset   stripes   capitals overlap scattered statement capped
Basalt       | dark    | minimal architecture       | slice     airy  left     edge    .        compact  square   .         airy     wide    seamless  .         quiet
Beacon       | crisp   | campaign community         | banner    tabs  tab      keyline topline  .        raised   spotlight .        stack   .         bubble    capped
Bistro       | warm    | food hospitality           | slice     big   flanked  arch    list     stitched outlined .         slanted  overlap portraits statement aligned
Boathouse    | fresh   | travel hospitality         | banner    airy  side     print   stagger  sheets   capsule  ruled     .        overlap mosaic    .         columns
Bodega       | bold    | shop food                  | block     boxed tab      block   joined   stitched offset   dots      .        panel   .         marked    panel
Bookshop     | paper   | writing shop               | letter    caps  ruled    print   .        hairline link     ruled     .        narrow  scattered marked    quiet
Boutique     | luxe    | fashion shop               | tall      caps  flanked  mat     stagger  generous square   .         airy     narrow  portraits statement quiet
Brickworks   | crisp   | trades architecture        | masthead  solid numbered block   joined   heavy    raised   .         stamped  panel   .         .         capped
Cabana       | fresh   | travel playful             | billboard .     .        circle  topline  sheets   capsule  sunrise   lower    stack   portraits bubble    panel
Cadence      | dark    | music minimal              | offset    airy  numbered edge    list     hairline link     rings     lower    wide    spaced    statement aligned
Canvas       | soft    | art portfolio              | offset    .     left     mat     stagger  generous .        .         quiet    wide    mosaic    statement quiet
Caravan      | warm    | travel community           | billboard boxed tab      print   tilted   stitched raised   rings     .        overlap scattered bubble    capped
Carousel     | playful | kids events                | framed    tabs  tab      circle  tilted   sheets   raised   stripes   .        panel   scattered bubble    panel
Cedar        | warm    | trades handmade            | block     big   ruled    keyline topline  stitched outlined .         .        wide    .         marked    columns
Chapel       | luxe    | wedding classic            | letter    caps  flanked  arch    .        generous outlined .         quiet    stack   portraits statement quiet
Cinema       | dark    | film bold                  | banner    caps  .        edge    stagger  compact  square   spotlight airy     stack   seamless  statement quiet
Citadel      | crisp   | professional business      | inverse   tabs  side     edge    topline  hairline .        .         .        panel   .         marked    columns
Clocktower   | paper   | classic community          | masthead  boxed flanked  mat     joined   hairline outlined .         .        narrow  .         marked    capped
Cobblestone  | warm    | hospitality classic        | tall      airy  ruled    arch    list     stitched outlined dots      .        panel   portraits marked    aligned
Codex        | tech    | tech writing               | mirrored  caps  numbered keyline list     hairline link     ruled     .        narrow  .         marked    aligned
Colonnade    | luxe    | architecture luxury        | masthead  caps  side     mat     joined   generous square   .         airy     wide    portraits statement columns
Compass      | fresh   | travel education           | offset    boxed numbered circle  topline  hairline capsule  rings     .        overlap .         .         columns
Conservatory | soft    | wellness calm              | framed    airy  flanked  arch    .        sheets   capsule  sunrise   quiet    overlap spaced    bubble    panel
Cottage      | warm    | personal handmade          | letter    .     tab      print   tilted   stitched .        ruled     .        panel   scattered bubble    quiet
Courtyard    | paper   | hospitality calm           | slice     airy  side     arch    .        generous outlined halves    .        wide    spaced    statement aligned
Crescent     | dark    | beauty dark                | letter    airy  flanked  arch    topline  sheets   outlined spotlight slanted  overlap portraits statement panel
Depot        | tech    | trades tech                | block     boxed numbered edge    joined   stitched offset   stripes   capitals panel   .         marked    capped
Dockside     | fresh   | food travel                | banner    solid left     block   .        heavy    offset   .         .        overlap mosaic    .         capped
Dune         | soft    | minimal travel             | stacked   airy  .        mat     list     generous link     sunrise   quiet    stack   spaced    statement quiet
Easel        | playful | art kids                   | mirrored  tabs  tab      print   stagger  .        raised   dots      .        wide    scattered bubble    capped
Echo         | dark    | music art                  | poster    airy  numbered circle  list     compact  link     rings     lower    narrow  seamless  .         aligned
Fable        | paper   | writing kids               | letter    big   flanked  arch    tilted   sheets   capsule  .         slanted  stack   scattered bubble    quiet
Ferry        | fresh   | travel business            | slice     tabs  left     keyline topline  sheets   capsule  .         .        wide    .         marked    panel
Festival     | bold    | events music               | inverse   solid tab      block   tilted   heavy    raised   stripes   giant    panel   scattered statement capped
Foundry      | crisp   | trades bold                | poster    solid ruled    block   joined   heavy    square   .         giant    wide    seamless  marked    capped
Fresco       | soft    | art calm                   | overlap   airy  flanked  mat     stagger  sheets   outlined halves    quiet    overlap mosaic    statement quiet
Gazette      | paper   | editorial community        | masthead  big   left     edge    joined   heavy    link     .         stamped  narrow  .         marked    columns
Glasshouse   | fresh   | wellness business          | framed    tabs  side     keyline .        sheets   capsule  spotlight .        panel   spaced    .         panel
Greenhouse   | warm    | food wellness              | mirrored  airy  tab      arch    topline  stitched .        dots      lower    overlap mosaic    bubble    aligned
Grove        | soft    | wellness community         | tall      .     left     circle  stagger  sheets   capsule  sunrise   .        stack   portraits bubble    quiet
Harbor       | crisp   | professional travel        | banner    airy  numbered edge    topline  hairline square   .         .        wide    .         marked    columns
Hearthside   | warm    | food personal              | framed    big   flanked  print   .        stitched outlined ruled     slanted  overlap scattered statement panel
Heirloom     | luxe    | wedding handmade           | mirrored  caps  ruled    mat     list     hairline outlined .         slanted  narrow  portraits statement aligned
Horizon      | fresh   | startup travel             | stacked   airy  .        edge    topline  generous capsule  halves    giant    wide    mosaic    statement columns
Icehouse     | crisp   | minimal tech               | offset    caps  side     edge    joined   compact  square   .         quiet    narrow  seamless  .         quiet
Inkwell      | paper   | writing personal           | letter    airy  numbered mat     list     hairline link     ruled     quiet    narrow  spaced    marked    quiet
Jubilee      | playful | events kids                | billboard tabs  tab      circle  tilted   sheets   raised   stripes   .        stack   mosaic    bubble    panel
Juniper      | soft    | beauty wellness            | mirrored  airy  flanked  circle  topline  .        capsule  .         lower    overlap spaced    statement quiet
Kiosk        | bold    | shop campaign              | inverse   boxed tab      edge    joined   stitched offset   dots      capitals panel   seamless  .         capped
Lantern      | dark    | hospitality events         | framed    airy  flanked  arch    .        sheets   capsule  spotlight slanted  panel   portraits statement panel
Lighthouse   | crisp   | professional community     | block     big   side     keyline topline  hairline raised   rings     stamped  wide    .         marked    columns
Loft         | tech    | design portfolio           | slice     caps  left     edge    stagger  compact  link     .         lower    wide    seamless  .         aligned
Lookout      | fresh   | travel bold                | poster    airy  left     print   stagger  sheets   offset   sunrise   .        overlap scattered .         columns
Marina       | soft    | hospitality travel         | billboard airy  side     mat     topline  sheets   capsule  .         .        wide    mosaic    .         panel
Meadow       | warm    | food calm                  | stacked   .     flanked  arch    list     generous outlined sunrise   quiet    stack   spaced    bubble    quiet
Mercantile   | paper   | shop classic               | masthead  tabs  tab      print   joined   stitched offset   .         .        panel   .         marked    capped
Mezzanine    | luxe    | architecture design        | overlap   solid side     edge    stagger  hairline square   halves    .        overlap portraits .         columns
Mosaic       | playful | art community              | offset    boxed ruled    block   joined   heavy    raised   dots      .        panel   mosaic    .         capped
Museum       | luxe    | art minimal                | letter    caps  numbered mat     list     generous link     .         airy     wide    spaced    statement aligned
Newsstand    | bold    | editorial shop             | poster    big   ruled    edge    joined   heavy    square   .         capitals narrow  .         marked    columns
Observatory  | dark    | tech education             | stacked   caps  numbered keyline joined   hairline outlined rings     quiet    wide    .         marked    columns
Orchard      | warm    | food shop                  | mirrored  big   tab      circle  stagger  sheets   raised   .         .        overlap portraits bubble    panel
Outpost      | tech    | travel trades              | inverse   boxed ruled    print   topline  stitched offset   .         stamped  panel   scattered marked    aligned
Pavilion     | soft    | events wedding             | banner    airy  flanked  arch    .        generous capsule  halves    airy     stack   spaced    statement quiet
Pier         | crisp   | portfolio minimal          | tall      airy  numbered edge    list     compact  link     .         .        wide    seamless  .         quiet
Pinnacle     | crisp   | business startup           | slice     solid side     block   topline  .        square   .         giant    panel   .         .         columns
Playhouse    | playful | kids events                | inverse   tabs  tab      circle  tilted   heavy    capsule  dots      .        overlap scattered bubble    capped
Postcard     | paper   | travel personal            | billboard .     flanked  print   tilted   stitched raised   .         slanted  panel   scattered bubble    quiet
Promenade    | luxe    | fashion luxury             | banner    caps  left     edge    stagger  generous link     .         airy     overlap portraits statement quiet
Quarry       | dark    | trades bold                | block     solid numbered block   joined   heavy    offset   stripes   capitals wide    seamless  marked    capped
Quill        | paper   | writing education          | mirrored  airy  ruled    keyline list     hairline link     .         slanted  narrow  .         marked    aligned
Rooftop      | tech    | startup music              | tall      tabs  .        keyline stagger  sheets   capsule  spotlight giant    overlap mosaic    statement panel
Rosewood     | luxe    | beauty hospitality         | framed    caps  flanked  circle  .        sheets   outlined .         slanted  stack   portraits statement panel
Saloon       | bold    | hospitality music          | masthead  solid flanked  mat     tilted   heavy    outlined stripes   capitals panel   scattered statement capped
Sandbar      | fresh   | travel playful             | framed    airy  tab      block   stagger  sheets   capsule  rings     lower    overlap mosaic    bubble    panel
Skylight     | soft    | minimal wellness           | offset    airy  side     keyline topline  generous .        spotlight quiet    stack   spaced    .         quiet
Solstice     | dark    | events art                 | billboard airy  flanked  mat     .        sheets   outlined sunrise   airy     overlap mosaic    statement panel
Sunroom      | fresh   | wellness personal          | letter    tabs  tab      arch    topline  sheets   capsule  sunrise   .        wide    portraits bubble    quiet
Terrace      | warm    | hospitality food           | overlap   big   side     arch    stagger  stitched outlined .         .        overlap mosaic    statement aligned
Treehouse    | playful | kids community             | slice     boxed tab      print   tilted   sheets   raised   ruled     lower    panel   scattered bubble    capped
Tribune      | crisp   | editorial campaign         | masthead  solid numbered edge    joined   hairline square   .         capitals narrow  seamless  marked    columns
Vineyard     | luxe    | food wedding               | tall      big   flanked  mat     list     generous outlined .         slanted  wide    portraits statement aligned
Waypoint     | tech    | travel tech                | banner    boxed numbered keyline joined   stitched offset   dots      .        panel   .         marked    capped
Wharf        | crisp   | trades travel              | billboard solid ruled    edge    topline  heavy    raised   .         stamped  wide    seamless  marked    capped
Willow       | soft    | calm personal              | overlap   airy  left     arch    list     sheets   link     halves    quiet    narrow  spaced    bubble    quiet
`;
