
var rule = {
    title: '360影视',
    host: 'https://360zy.com',
    homeUrl: 'https://360zy.com/api.php/provide/vod/?ac=videolist&t=38&pg=1',
    url: 'https://360zy.com/api.php/provide/vod/?ac=videolist&t=fyclass&pg=fypage',
    searchUrl: 'https://360zy.com/api.php/provide/vod/?ac=videolist&wd=**&pg=fypage',
    detailUrl: 'https://360zy.com/api.php/provide/vod/?ac=detail&ids=fyid',
    class_name: '国产动漫&日韩动漫&欧美动漫&动画片&动漫&电影&连续剧&国产剧&综艺',
    class_url: '38&40&39&29&4&1&2&13&3',
    play_parse: true,
    lazy: 'js:var u=input.replace(/^https:\\/\\//,"http://");input={parse:0,url:u};',
    headers: {'User-Agent':'Mozilla/5.0'},
    timeout: 15000,
    推荐: 'js:var r=JSON.parse(request(input));var d=[];(r.list||[]).forEach(function(it){d.push({title:it.vod_name,img:it.vod_pic?("http://images.weserv.nl/?url=ssl:"+it.vod_pic.replace(/^https?:\\/\\//,"")+"&output=jpg"):"",desc:it.vod_remarks||"",url:String(it.vod_id)})});setResult(d);',
    一级: 'js:var r=JSON.parse(request(input));var d=[];(r.list||[]).forEach(function(it){d.push({title:it.vod_name,img:it.vod_pic?("http://images.weserv.nl/?url=ssl:"+it.vod_pic.replace(/^https?:\\/\\//,"")+"&output=jpg"):"",desc:it.vod_remarks||"",url:String(it.vod_id)})});setResult(d);',
    搜索: 'js:var r=JSON.parse(request(input));var d=[];(r.list||[]).forEach(function(it){d.push({title:it.vod_name,img:it.vod_pic?("http://images.weserv.nl/?url=ssl:"+it.vod_pic.replace(/^https?:\\/\\//,"")+"&output=jpg"):"",desc:it.vod_remarks||"",url:String(it.vod_id)})});setResult(d);',
    二级: 'js:var r=JSON.parse(request(input));var it=(r.list||[])[0]||{};var pu=(it.vod_play_url||"").replace(/https:\\/\\//g,"http://");VOD={vod_id:String(it.vod_id||""),vod_name:it.vod_name||"",vod_pic:it.vod_pic?("http://images.weserv.nl/?url=ssl:"+it.vod_pic.replace(/^https?:\\/\\//,"")+"&output=jpg"):"",vod_remarks:it.vod_remarks||"",vod_actor:it.vod_actor||"",vod_director:it.vod_director||"",vod_content:(it.vod_content||"").replace(/<[^>]+>/g,""),vod_play_from:it.vod_play_from||"在线播放",vod_play_url:pu};'
};
