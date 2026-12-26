-- The builder inserts validated UTF-8 literals. Empty in the source tree.
local edits = { -- GENERATED
}
local kind = "keen::LocaTagCollectionResourceData"
local prefix = "[enshrouded_rus] "

local function readLanguage(language)
    local blob = assert(game.assets.get_content(language.data.hash), "missing language data")
    return blob:read_data():read_resource(kind)
end

-- The effective RU order must use all live EN arguments, including repeats.
local function matchesArguments(args, order)
    if #args ~= #order then return false end
    local used = {}
    for _, wanted in ipairs(order) do
        local found
        for i, arg in ipairs(args) do
            if not used[i] and arg.type == wanted.type and arg.id == wanted.id then
                found = i
                break
            end
        end
        if not found then return false end
        used[found] = true
    end
    return true
end

local function patch()
    local resources = game.assets.get_resources_by_type("keen::LocaTagCollectionResource")
    assert(#resources == 1, "unexpected number of localization resources")
    local languages = {}
    for _, language in ipairs(resources[1].data.languages) do
        local name = language.language
        if name == "En_Us" or name == "Ru_Ru" then
            assert(not languages[name], "duplicate language " .. name)
            languages[name] = language
        end
    end
    local english = readLanguage(assert(languages.En_Us, "missing En_Us"))
    local russian = readLanguage(assert(languages.Ru_Ru, "missing Ru_Ru"))
    local sources, seen = {}, {}
    for _, entry in ipairs(english.tags) do
        local id = entry.id.value
        if edits[id] then
            assert(sources[id] == nil, "duplicate English ID " .. id)
            sources[id] = entry
        end
    end

    local applied, skipped = 0, 0
    for _, entry in ipairs(russian.tags) do
        local id = entry.id.value
        local edit = edits[id]
        if edit then
            assert(not seen[id], "duplicate Russian ID " .. id)
            seen[id] = true
            local source, order = sources[id], edit[4]
            if source and source.text == edit[1] and entry.text == edit[2]
                and matchesArguments(source.arguments or {}, order or entry.arguments or {}) then
                entry.text = edit[3]
                if order then entry.arguments = order end
                applied = applied + 1
            else
                print(prefix .. "changed or conflicting ID " .. id)
                skipped = skipped + 1
            end
        end
    end
    for id in pairs(edits) do
        if not seen[id] then
            print(prefix .. "missing ID " .. id)
            skipped = skipped + 1
        end
    end

    -- Only publish a new reference after the whole table is serialized.
    if applied > 0 then
        local bytes = buffer.create()
        bytes:write_resource(kind, russian)
        local created = game.assets.create_content(bytes)
        languages.Ru_Ru.data.hash = game.guid.to_content_hash(created.guid)
    end
    print(prefix .. "applied=" .. applied .. " skipped=" .. skipped)
end

local ok, message = pcall(patch)
if not ok then print(prefix .. "patch disabled: " .. tostring(message)) end
