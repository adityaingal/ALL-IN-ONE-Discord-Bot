const ytdl = require('ytdl-core');
const axios = require('axios');

async function getPlayerJS(playerUrl) {
    const response = await axios.get(playerUrl);
    return response.data;
}

function extractFunctions(playerJs) {
    const functions = {};
    const functionRegex = /([a-zA-Z_$][\w$]*)\s*=\s*function\s*\(\w*\)\s*\{([^}]+)\}/g;
    let match;
    while ((match = functionRegex.exec(playerJs)) !== null) {
        functions[match[1]] = match[2];
    }
    const reverseFunction = playerJs.match(/reverse:\s*function\s*\(\w*\)\s*\{([^}]+)\}/);
    const sliceFunction = playerJs.match(/slice:\s*function\s*\(\w*\)\s*\{([^}]+)\}/);
    functions.reverse = reverseFunction ? reverseFunction[1] : null;
    functions.slice = sliceFunction ? sliceFunction[1] : null;
    return functions;
}

async function decryptSignature(encryptedSignature, nParam, playerUrl) {
    try {
        const playerJs = await getPlayerJS(playerUrl);
        const funcObj = extractFunctions(playerJs);
        
        let signature = encryptedSignature;
        const n = parseInt(nParam);
        const ops = (n >>> 0).toString().split('').map(c => parseInt(c));
        
        for (const op of ops) {
            if (op === 0) {
                const arg = nParam.charCodeAt(0) - 87;
                signature = signature.split('').reverse().join('');
            } else if (op === 1) {
                signature = signature.slice(1);
            } else if (op === 2) {
                const arg = parseInt(nParam);
                signature = signature.slice(arg);
            } else if (op === 3) {
                const args = funcObj.n && funcObj.n;
                if (args) {
                    signature = args(signature);
                } else {
                    signature = signature.replace(/^./, sig => sig.slice(0, -1));
                }
            }
        }
        
        return {
            decrypted_signature: signature,
            decrypted_n_sig: nParam
        };
    } catch (error) {
        throw new Error(`Failed to decrypt signature: ${error.message}`);
    }
}

async function getSTS(playerUrl) {
    try {
        const info = await ytdl.getBasicInfo(playerUrl);
        const sts = info.player_response && info.player_response.sts ? info.player_response.sts : '';
        return { sts };
    } catch (error) {
        throw new Error(`Failed to get STS: ${error.message}`);
    }
}

async function resolveUrl(streamUrl, playerUrl, encryptedSignature, signatureKey, nParam) {
    try {
        let resolvedUrl = streamUrl;
        
        if (encryptedSignature && playerUrl) {
            const { decrypted_signature } = await decryptSignature(encryptedSignature, nParam, playerUrl);
            const urlObj = new URL(streamUrl);
            urlObj.searchParams.set(signatureKey || 'sig', decrypted_signature);
            resolvedUrl = urlObj.toString();
        }
        
        return { resolved_url: resolvedUrl };
    } catch (error) {
        throw new Error(`Failed to resolve URL: ${error.message}`);
    }
}

module.exports = {
    decryptSignature,
    getSTS,
    resolveUrl
};